import { Injectable } from '@angular/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { isPlatform } from '@ionic/angular/lazy';
import type { Workbook, Worksheet } from 'exceljs';
import { Game, Throw, ThrowBall } from 'src/app/core/models/game.model';
import { HandicapRule, League } from 'src/app/core/models/league.model';
import { HighlightItemStats, LeaveStats, Stats } from 'src/app/core/models/stats.model';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { findBall, formatThrowBall, getGameBallLabels, getThrowBallKey, migrateGameBalls, toGameBall } from '../../utils/game-utils/game-ball.utils';
import { isSplit } from '../../utils/game-utils/pin.utils';
import { normalizeHandicap } from '../../utils/league-utils/handicap.utils';
import {
  createLeague,
  defaultSeasonName,
  fromDateInput,
  newSeasonId,
  parseNumber,
  sortSeasons,
  startOfDay,
  toDateInput,
} from '../../utils/league-utils/league.utils';
import { sortGameHistoryByDate } from '../../utils/sort-utils/sort.utils';
import { GameFilterService } from '../game-filter/game-filter.service';
import { GameStatsService } from '../game-stats/game-stats.service';
import { timestampedFileName } from 'src/app/core/utils/file-utils/file-name.utils';
import { saveFileFromWeb } from 'src/app/core/utils/file-utils/web-file-save.utils';

type ExcelCellValue = string | number | boolean | Date | null;
type ExcelRow = Record<string, ExcelCellValue>;

/**
 * 'cancelled' means the file was generated and written to disk, but the user
 * dismissed the native share sheet without saving/sending it anywhere —
 * distinct from 'permission-denied' so the UI doesn't show a misleading
 * permission alert for a plain cancel.
 */
export type ExcelExportResult = 'success' | 'cancelled' | 'permission-denied';

const GAME_SHEET_NAME = 'Game History';
const LEAGUE_SHEET_NAME = 'Leagues';

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable({
  providedIn: 'root',
})
export class ExcelService {
  #excelJs?: Promise<typeof import('exceljs')>;

  constructor(
    private hapticService: HapticService,
    private gamesStore: GamesStore,
    private ballsStore: BallsStore,
    private leaguesStore: LeaguesStore,
    private gameFilterService: GameFilterService,
    private statsService: GameStatsService,
  ) {}

  // TODO make one folder for all and one for each league and in there have stats and game history for the league
  async exportToExcel(): Promise<ExcelExportResult> {
    try {
      const isTemplateExport = this.gamesStore.games().length === 0;
      const gamesForExport = isTemplateExport ? [this.createSampleGame()] : this.gamesStore.games();
      const leaguesForExport = isTemplateExport ? this.withSampleLeague(this.leaguesStore.leagueList()) : this.leaguesStore.leagueList();
      const buffer = await this.generateExcelWorkbook(gamesForExport, leaguesForExport);

      const isIos = isPlatform('ios');
      if (isIos) {
        const permissionRequestResult = await Filesystem.requestPermissions();
        if (permissionRequestResult.publicStorage !== 'granted') {
          return 'permission-denied';
        }
      }

      this.hapticService.vibrate(ImpactStyle.Light);
      const fileName = isTemplateExport ? 'lightningbowl_import_template.xlsx' : timestampedFileName('game_data', 'xlsx');
      const completed = await this.saveExcelFile(buffer, fileName);
      return completed ? 'success' : 'cancelled';
    } catch (error) {
      console.error('Error exporting to Excel:', error);
      throw new Error(`Export failed: ${error}`);
    }
  }

  async generateExcelArrayBuffer(): Promise<ArrayBuffer> {
    return await this.generateExcelWorkbook();
  }

  async readExcelData(file: File): Promise<ExcelRow[]> {
    try {
      const workbook = await this.loadWorkbook(file);
      return this.worksheetRows(workbook.worksheets[0]);
    } catch (error) {
      console.error('Error reading Excel data:', error);
      throw new Error(`Failed to read Excel file: ${error}`);
    }
  }

  /**
   * Imports an Excel file: the games from the game history sheet (the first sheet in files that don't
   * name it) and, from files exported since leagues had types and seasons, the leagues sheet. A file
   * with only a leagues sheet imports just the leagues. Files without one get their leagues from the
   * games, as leagues without seasons.
   */
  async importExcelFile(file: File): Promise<void> {
    let workbook: Workbook;
    try {
      workbook = await this.loadWorkbook(file);
    } catch (error) {
      console.error('Error reading Excel data:', error);
      throw new Error(`Failed to read Excel file: ${error}`);
    }
    const leagueSheet = workbook.getWorksheet(LEAGUE_SHEET_NAME);
    // the first row is the header
    const leagues = leagueSheet ? this.readLeagueRows(this.worksheetRows(leagueSheet).slice(1)) : [];
    const gameSheet = workbook.getWorksheet(GAME_SHEET_NAME) ?? workbook.worksheets.find((worksheet) => worksheet.name !== LEAGUE_SHEET_NAME);
    if (gameSheet) await this.transformData(this.worksheetRows(gameSheet));
    for (const league of leagues) {
      const existing = this.leaguesStore.getLeague(league.name);
      const imported: League = { ...league, createdAt: existing?.createdAt || league.createdAt };
      if (existing?.seasons.length && league.seasons.length === 0) {
        // a sheet without seasons for a league doesn't take away seasons set up here, nor their handicap
        imported.type = existing.type;
        imported.seasons = existing.seasons;
        delete imported.handicap;
      }
      await this.leaguesStore.saveLeague(imported);
    }
    // games from files without saved handicaps get theirs from the rules just imported
    await this.gamesStore.recordHandicaps();
  }

  async transformData(data: ExcelRow[]): Promise<void> {
    try {
      const gameData: Game[] = [];

      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const frames = [];
        const isPinMode = (row['isPinMode'] as string)?.trim().toLowerCase() === 'true';

        for (let j = 1; j <= 10; j++) {
          const frameIndex = j;
          const frame: {
            frameIndex: number;
            throws: { value: number; throwIndex: number; pinsLeftStanding?: number[]; isSplit?: boolean; ball?: ThrowBall }[];
          } = {
            frameIndex: frameIndex,
            throws: [],
          };

          const throwsData = row[`Frame ${frameIndex}`] as string;
          const throwValues: number[] = [];

          if (typeof throwsData === 'string' && throwsData.trim() !== '') {
            if (throwsData.includes('/')) {
              throwValues.push(...throwsData.split(' / ').map((value: string) => parseInt(value)));
            } else {
              throwValues.push(parseInt(throwsData));
            }
          }

          const pinsLeft1 = (row[`Frame ${frameIndex} Throw 1`] as string) || '';
          const pinsLeft2 = (row[`Frame ${frameIndex} Throw 2`] as string) || '';
          const pinsLeft3 = frameIndex === 10 ? (row[`Frame ${frameIndex} Throw 3`] as string) || '' : '';
          const pinsLefts = [pinsLeft1, pinsLeft2, pinsLeft3];
          const ball1 = (row[`Frame ${frameIndex} Ball 1`] as string) || '';
          const ball2 = (row[`Frame ${frameIndex} Ball 2`] as string) || '';
          const ball3 = frameIndex === 10 ? (row[`Frame ${frameIndex} Ball 3`] as string) || '' : '';
          const throwBalls = [ball1, ball2, ball3];

          const maxThrowsInFrame = frameIndex === 10 ? 3 : 2;

          for (let k = 0; k < throwValues.length && k < maxThrowsInFrame; k++) {
            const throwObj: { value: number; throwIndex: number; pinsLeftStanding?: number[]; isSplit?: boolean; ball?: ThrowBall } = {
              value: throwValues[k],
              throwIndex: k + 1,
            };

            const throwBall = throwBalls[k]?.trim();
            if (throwBall) {
              throwObj.ball = toGameBall(throwBall, this.ballsStore.arsenal(), this.ballsStore.knownBalls());
            }

            if (isPinMode) {
              const pinsLeftString = pinsLefts[k];

              if (pinsLeftString.trim() === '') {
                throwObj.pinsLeftStanding = [];
              } else if (pinsLeftString.trim().length > 0) {
                const pinArray = pinsLeftString
                  .split(',')
                  .map((p) => parseInt(p))
                  .filter((p) => !isNaN(p));
                if (pinArray.length > 0) {
                  throwObj.pinsLeftStanding = pinArray;
                  if (frameIndex < 9) {
                    if (k === 0) throwObj.isSplit = !!isSplit(pinArray);
                  } else {
                    const prevThrow = frame.throws[k - 1];

                    let allowSplit = true;

                    if (prevThrow) {
                      const prevValue = prevThrow.value;
                      const prevWasSplit = prevThrow.isSplit;
                      const prevWasSpareOrStrike = prevValue === 10;

                      if (prevWasSplit && !prevWasSpareOrStrike) {
                        allowSplit = false;
                      }
                    }

                    if (allowSplit) {
                      throwObj.isSplit = isSplit(pinArray);
                    }
                  }
                }
              } else {
                throwObj.pinsLeftStanding = [];
              }
            }

            frame.throws.push(throwObj);
          }
          frames.push(frame);
        }

        const game: Game = {
          gameId: row['Game'] as string,
          date: new Date(row['Date'] as string).getTime(),
          frames: frames,
          totalScore: parseInt(row['Total Score'] as string),
          frameScores: (row['Frame Scores'] as string).split(', ').map((score: string) => parseInt(score)),
          league: row['League'] as string,
          isPractice: (row['Practice'] as string)?.trim().toLowerCase() === 'true',
          isClean: (row['Clean'] as string)?.trim().toLowerCase() === 'true',
          isPerfect: (row['Perfect'] as string)?.trim().toLowerCase() === 'true',
          isSeries: (row['Series'] as string)?.trim().toLowerCase() === 'true',
          seriesId: row['Series ID'] as string,
          isPinMode: isPinMode,
          patterns: (row['Patterns'] as string)?.trim()
            ? (row['Patterns'] as string).split(', ').slice(0, 2)
            : (row['Pattern'] as string)?.trim()
              ? [(row['Pattern'] as string).trim()]
              : [],
          balls: (row['Balls'] as string)?.trim()
            ? (row['Balls'] as string)
                .split(', ')
                .filter((ball) => !!ball.trim())
                .map((ball) => toGameBall(ball, this.ballsStore.arsenal(), this.ballsStore.knownBalls()))
            : [],
          note: row['Notes'] as string,
        };
        const handicap = parseInt(String(row['Handicap'] ?? ''));
        if (game.league && handicap >= 0) game.handicap = { value: handicap, league: game.league };

        gameData.push(game);
      }

      const ballsOf = (games: Game[]) =>
        games.flatMap((game) => [...(game.balls ?? []), ...game.frames.flatMap((frame) => frame.throws.flatMap((t) => (t.ball ? [t.ball] : [])))]);
      await this.ballsStore.resolveBallNames(ballsOf(gameData));
      // after resolving, so the games take the catalog spelling of the balls just fetched
      const weighed = gameData.map((game) => migrateGameBalls(game, this.ballsStore.arsenal(), this.ballsStore.knownBalls()));
      const uniqueBalls = new Map(ballsOf(weighed).map((ball) => [getThrowBallKey(ball), ball]));
      for (const ball of uniqueBalls.values()) {
        const ballToAdd = this.ballsStore.findKnownBall(ball);
        if (ballToAdd && !findBall(ball, this.ballsStore.arsenal())) {
          await this.ballsStore.saveBallToArsenal(ballToAdd);
        }
      }
      const sortedGames = sortGameHistoryByDate(weighed);
      // leagues the games refer to, created as they were before seasons when the file has no leagues sheet
      await this.leaguesStore.migrateLeagues(sortedGames);
      await this.gamesStore.saveGamesToLocalStorage(sortedGames);
      this.gameFilterService.setDefaultFilters();
    } catch (error) {
      console.error('Error transforming data:', error);
      throw new Error(`Data transformation failed: ${error}`);
    }
  }

  private async generateExcelWorkbook(gameHistory: Game[] = this.gamesStore.games(), leagues = this.leaguesStore.leagueList()): Promise<ArrayBuffer> {
    try {
      const gameData = this.getGameDataForExport(gameHistory);
      const { overall, spares, throwStats, strike, special, playFrequency, series, pinStats } = this.getStatsTablesForExport(
        this.statsService.currentStats(),
      );

      const ExcelJS = await this.loadExcelJs();
      const workbook = new ExcelJS.Workbook();
      const gameWorksheet = workbook.addWorksheet(GAME_SHEET_NAME);
      // right after the games: the two sheets an import reads
      if (leagues.length > 0) {
        this.addLeagueWorksheet(workbook, leagues);
      }
      const statsWorksheet = workbook.addWorksheet('Statistics');

      // Game History Table
      this.addTable(gameWorksheet, 'GameHistoryTable', 'A1', Object.keys(gameData[0]), gameData);
      this.addHeaderNotes(gameWorksheet, 1, this.getGameHistoryNotes());

      // Stats Tables
      const sections = [
        { name: 'OverallStats', start: 'A1', headers: ['Overall', 'Value'], data: overall },
        { name: 'SparesStats', start: 'D1', headers: ['Spares', 'Value'], data: spares },
        { name: 'ThrowStats', start: 'G1', headers: ['Throw', 'Value'], data: throwStats },
        { name: 'PinStats', start: 'J1', headers: ['Pin', 'Value'], data: pinStats },
        { name: 'StrikeStats', start: 'M1', headers: ['Strike', 'Value'], data: strike },
        { name: 'SpecialStats', start: 'P1', headers: ['Special', 'Value'], data: special },
        { name: 'PlayFrequency', start: 'S1', headers: ['Frequency', 'Value'], data: playFrequency },
        { name: 'SeriesStats', start: 'V1', headers: ['Series', 'Value'], data: series },
      ];

      sections.forEach(({ name, start, headers, data }) => {
        this.addTable(statsWorksheet, name, start, headers, data);
      });

      // Set column widths for each section
      sections.forEach(({ headers, data }, idx) => {
        const startColIndex = idx * 3; // each section is 2 cols + 1-col gap
        this.setColumnWidths(statsWorksheet, headers, data, startColIndex + 1);
      });

      this.setColumnWidths(gameWorksheet, Object.keys(gameData[0]), gameData, 1);

      const allBallStats = this.statsService.allBallStats();
      if (allBallStats.length > 0) {
        this.addBallStatsWorksheet(workbook, allBallStats);
      }

      const allPatternStats = this.statsService.allPatternStats();
      if (allPatternStats.length > 0) {
        this.addPatternStatsWorksheet(workbook, allPatternStats);
      }

      const allLeaves = this.statsService.allLeaves();
      if (allLeaves.length > 0) {
        this.addLeaveStatsWorksheet(workbook, allLeaves);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      return buffer;
    } catch (error) {
      console.error('Error generating Excel workbook:', error);
      throw new Error(`Excel generation failed: ${error}`);
    }
  }

  /** @returns false only when the user dismissed the native share sheet without saving/sending the file anywhere. */
  private async saveExcelFile(buffer: ArrayBuffer, fileName: string): Promise<boolean> {
    try {
      if (isPlatform('desktop') || isPlatform('mobileweb') || isPlatform('pwa')) {
        // Phones/tablets get the share sheet, desktop a save dialog; see saveFileFromWeb.
        const result = await saveFileFromWeb(new Blob([buffer], { type: XLSX_MIME_TYPE }), fileName, {
          preferShare: !isPlatform('desktop'),
        });
        return result !== 'cancelled';
      }

      let binary = '';
      const bytes = new Uint8Array(buffer);
      const length = bytes.byteLength;

      for (let i = 0; i < length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }

      const base64Data = btoa(binary);
      const dataUri = `data:${XLSX_MIME_TYPE};base64,` + base64Data;

      await Filesystem.writeFile({
        path: fileName,
        data: dataUri,
        directory: Directory.Documents,
        recursive: true,
      });

      const fileUri = await Filesystem.getUri({
        directory: Directory.Documents,
        path: fileName,
      });

      try {
        await Share.share({
          title: fileName,
          url: fileUri.uri,
          dialogTitle: 'Save or Share Excel File',
        });
        return true;
      } catch (shareError) {
        if (shareError instanceof Error && shareError.message === 'Share canceled') {
          return false;
        }
        throw shareError;
      }
    } catch (error) {
      console.error('Error saving Excel file:', error);
      throw new Error(`Failed to save file: ${error}`);
    }
  }

  private getGameDataForExport(gameHistory: Game[]): Record<string, ExcelCellValue>[] {
    const baseHeaders = ['Game', 'Date', ...Array.from({ length: 10 }, (_, i) => `Frame ${i + 1}`), 'Total Score'];

    const pinHeaders: string[] = [];
    const throwBallHeaders: string[] = [];
    for (let i = 0; i < 10; i++) {
      const frameIndex = i + 1;
      pinHeaders.push(`Frame ${frameIndex} Throw 1`);
      pinHeaders.push(`Frame ${frameIndex} Throw 2`);
      throwBallHeaders.push(`Frame ${frameIndex} Ball 1`);
      throwBallHeaders.push(`Frame ${frameIndex} Ball 2`);

      if (frameIndex === 10) {
        pinHeaders.push(`Frame ${frameIndex} Throw 3`);
        throwBallHeaders.push(`Frame ${frameIndex} Ball 3`);
      }
    }

    const finalStaticHeaders = [
      'Frame Scores',
      'League',
      'Practice',
      'Clean',
      'Perfect',
      'Series',
      'Series ID',
      'Patterns',
      'Balls',
      'Notes',
      'isPinMode',
      'Handicap',
    ];

    const headers = [...baseHeaders, ...finalStaticHeaders, ...pinHeaders, ...throwBallHeaders];

    return gameHistory.map((game) => {
      const frameValues = Array.from({ length: 10 }, (_, i) => {
        if (game.frames[i]) {
          const throws = game.frames[i].throws.map((t: any) => t.value);
          if (throws.length === 1) {
            return `${throws[0]}`;
          } else if (throws.length === 2) {
            return `${throws[0]} / ${throws[1]}`;
          } else if (throws.length === 3) {
            return `${throws[0]} / ${throws[1]} / ${throws[2]}`;
          }
        }
        return '';
      });

      const pinData: string[] = [];
      const throwBallData: string[] = [];
      for (let i = 0; i < 10; i++) {
        const frame = game.frames[i];
        const frameIndex = i + 1;

        const framePins: string[] = ['', '', ''];
        const frameBalls: string[] = ['', '', ''];

        if (frame) {
          const pins = frame.throws.map((t: Throw) => t.pinsLeftStanding?.join(',') || '');
          const balls = frame.throws.map((t: Throw) => formatThrowBall(t.ball) || '');

          const maxThrows = frameIndex === 10 ? 3 : 2;
          for (let k = 0; k < maxThrows; k++) {
            framePins[k] = pins[k] || '';
            frameBalls[k] = balls[k] || '';
          }
        }

        pinData.push(framePins[0], framePins[1]);
        throwBallData.push(frameBalls[0], frameBalls[1]);
        if (frameIndex === 10) {
          pinData.push(framePins[2]);
          throwBallData.push(frameBalls[2]);
        }
      }

      const rowData = [
        game.gameId.toString(),
        new Date(game.date).toLocaleDateString('en-US'),
        ...frameValues,
        game.totalScore.toString(),
        game.frameScores.map((s) => s.toString()).join(', '),
        game.league || '',
        game.isPractice ? 'true' : 'false',
        game.isClean ? 'true' : 'false',
        game.isPerfect ? 'true' : 'false',
        game.isSeries ? 'true' : 'false',
        game.seriesId || '',
        game.patterns?.join(', ') || '',
        getGameBallLabels(game).join(', ') || '',
        game.note || '',
        game.isPinMode ? 'true' : 'false',
        game.handicap && game.handicap.league === game.league ? game.handicap.value.toString() : '',
        ...pinData,
        ...throwBallData,
      ];

      return headers.reduce(
        (obj, header, idx) => {
          obj[header] = rowData[idx];
          return obj;
        },
        {} as Record<string, ExcelCellValue>,
      );
    });
  }

  private getGameHistoryNotes(): Record<string, string> {
    const notes: Record<string, string> = {
      Game: 'Unique game ID. Keep existing IDs when updating imports. For new games, any unique value is fine.',
      Date: 'Date in MM/DD/YYYY format.',
      'Total Score': 'Final game score (sum of all frames).',
      'Frame Scores': 'Comma-separated cumulative frame totals. Example: 20, 40, 59, ...',
      League: 'League name for this game. Leave empty if not a league game.',
      Practice: 'Boolean value: true or false. Use true for practice games.',
      Clean: 'Boolean value: true or false. True means no open frames in the game.',
      Perfect: 'Boolean value: true or false. True means a 300 game.',
      Series: 'Boolean value: true or false. Set true if this game belongs to a series.',
      'Series ID': 'Use the same Series ID on each game that belongs to the same series.',
      Patterns: 'Optional. One or two pattern names separated by comma and space.',
      Balls: 'Optional. Ball names separated by comma and space.',
      Notes: 'Optional free-text note for the game.',
      Handicap: 'Optional. Handicap this league game was bowled with. Leave empty to work it out from the league.',
      isPinMode: 'Enter true for pin-layout mode, false for score-only mode.',
    };

    for (let frameIndex = 1; frameIndex <= 10; frameIndex++) {
      notes[`Frame ${frameIndex}`] = 'Throw values separated by " / ". Examples: "10", "9 / 1", "10 / 10 / 10" (10th frame).';
      notes[`Frame ${frameIndex} Throw 1`] = 'Pins left standing after throw 1, comma-separated (e.g. 7,10). Leave empty if none.';
      notes[`Frame ${frameIndex} Throw 2`] = 'Pins left standing after throw 2, comma-separated. Only relevant when isPinMode=true.';
      notes[`Frame ${frameIndex} Ball 1`] = 'Optional. Ball name used for throw 1 of this frame.';
      notes[`Frame ${frameIndex} Ball 2`] = 'Optional. Ball name used for throw 2 of this frame.';
      if (frameIndex === 10) {
        notes[`Frame ${frameIndex} Throw 3`] = 'Pins left standing after throw 3 in 10th frame (if present).';
        notes[`Frame ${frameIndex} Ball 3`] = 'Optional. Ball name used for throw 3 in the 10th frame.';
      }
    }

    return notes;
  }

  private addHeaderNotes(worksheet: Worksheet, rowNumber: number, notesMap: Record<string, string>): void {
    const row = worksheet.getRow(rowNumber);
    row.eachCell((cell) => {
      const headerName = cell.value?.toString();
      if (headerName && notesMap[headerName]) {
        cell.dataValidation = {
          type: 'custom',
          formulae: ['TRUE'],
          allowBlank: true,
          showInputMessage: true,
          promptTitle: headerName,
          prompt: notesMap[headerName],
        };
      }
    });
  }

  // TODO add new stats to export
  private getStatsTablesForExport(stats: Stats): Record<string, Record<string, ExcelCellValue>[]> {
    const formatPercent = (v: number) => `${v.toFixed(2)}%`;
    const formatFixed = (v: number) => v.toFixed(2);
    const formatRatio = (hits: number | undefined, opportunities: number | undefined): ExcelCellValue => {
      const h = hits ?? 0;
      const o = opportunities ?? 0;
      return o > 0 ? `${h} / ${o}` : `${h}`;
    };

    // Overall Stats
    const overallDefs: [string, ExcelCellValue][] = [
      ['Total Games', stats.totalGames.toString()],
      ['Perfect Games', stats.perfectGameCount.toString()],
      ['Clean Games', stats.cleanGameCount.toString()],
      ['Clean Game %', formatPercent(stats.cleanGamePercentage)],
      ['Average Score', formatFixed(stats.averageScore)],
      ['High Game', stats.highGame.toString()],
      ['Total Pins', stats.totalPins.toString()],
      ['First Ball Avg', formatFixed(stats.averageFirstCount)],
    ];
    const overall = overallDefs.map(([label, val]) => ({ Overall: label, Value: val }));

    // Throw Stats
    const throwDefs: [string, ExcelCellValue][] = [
      ['Total Strikes', stats.totalStrikes.toString()],
      ['Strikes per Game', formatFixed(stats.averageStrikesPerGame)],
      ['Total Spares', stats.totalSpares.toString()],
      ['Spares per Game', formatFixed(stats.averageSparesPerGame)],
      ['Total Opens', stats.totalSparesMissed.toString()],
      ['Opens per Game', formatFixed(stats.averageOpensPerGame)],
      ['Spare Conversion %', formatPercent(stats.overallSpareRate)],
      ['Mark %', formatPercent(stats.markPercentage)],
      ['Strike %', formatPercent(stats.strikePercentage)],
      ['Spare %', formatPercent(stats.sparePercentage)],
      ['Open %', formatPercent(stats.openPercentage)],
    ];
    const throwStats = throwDefs.map(([label, val]) => ({ Throw: label, Value: val }));

    // Spares Table
    const sparesEntries: [string, ExcelCellValue][] = [
      ['Total Spares Converted', stats.totalSpares.toString()],
      ['Total Spares Missed', stats.totalSparesMissed.toString()],
      ...stats.pinCounts.slice(1).map((count, index): [string, ExcelCellValue] => {
        const hit = count.toString();
        const miss = stats.missedCounts.slice(1)[index]?.toString() || '0';
        const rate = stats.spareRates.slice(1)[index] !== undefined ? formatPercent(stats.spareRates.slice(1)[index]) : '0%';
        return [`${index + 1} ${index + 1 === 1 ? 'Pin' : 'Pins'} Hit / Miss / Rate`, `${hit} / ${miss} / ${rate}`];
      }),
      ['Overall Spare Rate', formatPercent(stats.overallSpareRate)],
      ['Overall Missed Rate', formatPercent(stats.overallMissedRate)],
    ];
    const spares = sparesEntries.map(([metric, value]) => ({
      Spares: metric,
      Value: value,
    }));

    // Strike Stats
    const strikeDefs: [string, ExcelCellValue][] = [
      ['Turkeys', stats.turkeyCount?.toString() || '0'],
      ['4-Baggers', stats.bagger4Count?.toString() || '0'],
      ['5-Baggers', stats.bagger5Count?.toString() || '0'],
      ['6-Baggers', stats.bagger6Count?.toString() || '0'],
      ['7-Baggers', stats.bagger7Count?.toString() || '0'],
      ['8-Baggers', stats.bagger8Count?.toString() || '0'],
      ['9-Baggers', stats.bagger9Count?.toString() || '0'],
      ['10-Baggers', stats.bagger10Count?.toString() || '0'],
      ['11-Baggers', stats.bagger11Count?.toString() || '0'],
      ['Longest Strike Streak', stats['longestStrikeStreak']?.toString() || ''],
      ['Strike-to-Strike %', formatPercent(stats.strikeToStrikePercentage || 0)],
      ['Strikeouts (10th Frame)', stats.strikeoutCount?.toString() || '0'],
    ];
    const strike = strikeDefs.map(([label, val]) => ({ Strike: label, Value: val }));

    // Special Stats
    const specialDefs: [string, ExcelCellValue][] = [
      ['Dutch 200s', stats.dutch200Count?.toString() || '0'],
      ['Varipapa 300s', stats.varipapa300Count?.toString() || '0'],
      ['Full Spare Games', stats.allSparesGameCount?.toString() || '0'],
    ];
    const special = specialDefs.map(([label, val]) => ({ Special: label, Value: val }));

    // Play Frequency
    const freqDefs: [string, ExcelCellValue][] = [
      ['Avg Games/Week', stats.averageGamesPerWeek?.toFixed(2) || '0'],
      ['Avg Games/Month', stats.averageGamesPerMonth?.toFixed(2) || '0'],
      ['Avg Sessions/Week', stats.averageSessionsPerWeek?.toFixed(2) || '0'],
      ['Avg Sessions/Month', stats.averageSessionsPerMonth?.toFixed(2) || '0'],
      ['Avg Games/Session', stats.averageGamesPerSession?.toFixed(2) || '0'],
    ];
    const playFrequency = freqDefs.map(([label, val]) => ({ Frequency: label, Value: val }));

    // Series Stats
    const seriesDefs: [string, ExcelCellValue][] = [
      ['Avg 3-Series Score', stats.average3SeriesScore?.toFixed(2) || ''],
      ['High 3-Series', stats.high3Series?.toString() || ''],
      ['Avg 4-Series Score', stats.average4SeriesScore?.toFixed(2) || ''],
      ['High 4-Series', stats.high4Series?.toString() || ''],
      ['Avg 5-Series Score', stats.average5SeriesScore?.toFixed(2) || ''],
      ['High 5-Series', stats.high5Series?.toString() || ''],
      ['Avg 6-Series Score', stats.average6SeriesScore?.toFixed(2) || ''],
      ['High 6-Series', stats.high6Series?.toString() || ''],
    ];
    const series = seriesDefs.map(([label, val]) => ({ Series: label, Value: val }));

    // Pin Stats
    const pinDefs: [string, ExcelCellValue][] = [
      ['Pocket Hits (Hit/Total)', formatRatio(stats.pocketHits, stats.totalFirstBalls)],
      ['Pocket Hit %', formatPercent(stats.pocketHitPercentage || 0)],
      ['Single Pin Spares (Hit/Total)', formatRatio(stats.singlePinSpares, stats.singlePinSpareOpportunities)],
      ['Single Pin Spare %', formatPercent(stats.singlePinSparePercentage || 0)],
      ['Multi Pin Spares (Hit/Total)', formatRatio(stats.multiPinSpares, stats.multiPinSpareOpportunities)],
      ['Multi Pin Spare %', formatPercent(stats.multiPinSparePercentage || 0)],
      ['Non-Split Spares (Hit/Total)', formatRatio(stats.nonSplitSpares, stats.nonSplitSpareOpportunities)],
      ['Non-Split Spare %', formatPercent(stats.nonSplitSparePercentage || 0)],
      ['Split Conversions (Hit/Total)', formatRatio(stats.splits, stats.splitOpportunities)],
      ['Split Conversion %', formatPercent(stats.splitConversionPercentage || 0)],
      ['Makeable Splits (Hit/Total)', formatRatio(stats.makeableSplits, stats.makeableSplitOpportunities)],
      ['Makeable Split %', formatPercent(stats.makeableSplitPercentage || 0)],
    ];
    const pinStats = pinDefs.map(([label, val]) => ({ Pin: label, Value: val }));

    return { overall, spares, throwStats, strike, special, playFrequency, series, pinStats };
  }

  private addBallStatsWorksheet(workbook: Workbook, allBallStats: HighlightItemStats[]): void {
    const worksheet = workbook.addWorksheet('Ball Stats');
    const headers = ['Ball', 'Games', 'Avg', 'High', 'Low', 'Strike Rate %', 'Clean Games'];

    const rows = [...allBallStats]
      .sort((a, b) => b.avg - a.avg)
      .map((ball) => ({
        Ball: ball.name,
        Games: ball.gameCount,
        Avg: ball.avg.toFixed(2),
        High: ball.highestGame,
        Low: ball.lowestGame,
        'Strike Rate %': ball.strikeRate !== undefined ? `${ball.strikeRate.toFixed(2)}%` : '',
        'Clean Games': ball.cleanGameCount ?? '',
      }));

    this.addTable(worksheet, 'BallStats', 'A1', headers, rows);
    this.setColumnWidths(worksheet, headers, rows, 1);
  }

  private addPatternStatsWorksheet(workbook: Workbook, allPatternStats: HighlightItemStats[]): void {
    const worksheet = workbook.addWorksheet('Pattern Stats');
    const headers = ['Pattern', 'Games', 'Avg', 'High', 'Low', 'Strike Rate %', 'Clean Games'];

    const rows = [...allPatternStats]
      .sort((a, b) => b.avg - a.avg)
      .map((pattern) => ({
        Pattern: pattern.name,
        Games: pattern.gameCount,
        Avg: pattern.avg.toFixed(2),
        High: pattern.highestGame,
        Low: pattern.lowestGame,
        'Strike Rate %': pattern.strikeRate !== undefined ? `${pattern.strikeRate.toFixed(2)}%` : '',
        'Clean Games': pattern.cleanGameCount ?? '',
      }));

    this.addTable(worksheet, 'PatternStats', 'A1', headers, rows);
    this.setColumnWidths(worksheet, headers, rows, 1);
  }

  private addLeaveStatsWorksheet(workbook: Workbook, allLeaves: LeaveStats[]): void {
    const leaveWorksheet = workbook.addWorksheet('Pin Leave Stats');
    const sharedCols = ['Occurrences', 'Pickups', 'Pickup %', 'Misses', 'Miss %'];

    const formatLeave = (leave: LeaveStats, firstColName: string): Record<string, ExcelCellValue> => {
      const misses = leave.occurrences - leave.pickups;
      const missPercent = leave.occurrences > 0 ? (misses / leave.occurrences) * 100 : 0;
      return {
        [firstColName]: leave.pins.join('-'),
        Occurrences: leave.occurrences,
        Pickups: leave.pickups,
        'Pickup %': `${leave.pickupPercentage.toFixed(2)}%`,
        Misses: misses,
        'Miss %': `${missPercent.toFixed(2)}%`,
      };
    };

    const sortedAllLeaves = [...allLeaves].sort((a, b) => b.occurrences - a.occurrences);
    const commonLeaves = this.statsService.commonLeaves();
    const bestLeaves = this.statsService.bestLeaves();
    const worstLeaves = this.statsService.worstLeaves();

    const leaveSections = [
      { name: 'MostCommonLeaves', firstCol: 'Most Common Leave (Top 10)', data: commonLeaves },
      { name: 'BestSpares', firstCol: 'Best Spare Leave', data: bestLeaves },
      { name: 'WorstSpares', firstCol: 'Worst Spare Leave', data: worstLeaves },
      { name: 'AllLeaves', firstCol: 'All Leaves (by frequency)', data: sortedAllLeaves },
    ].filter((s) => s.data.length > 0);

    const sectionWidth = 7; // 6 data cols + 1 gap col
    leaveSections.forEach(({ name, firstCol, data }, idx) => {
      const headers = [firstCol, ...sharedCols];
      const rows = data.map((leave) => formatLeave(leave, firstCol));
      const startColNum = idx * sectionWidth + 1;
      const start = `${this.columnNumberToLetter(startColNum)}1`;
      this.addTable(leaveWorksheet, name, start, headers, rows);
      this.setColumnWidths(leaveWorksheet, headers, rows, startColNum);
    });
  }

  private columnNumberToLetter(colNum: number): string {
    let result = '';
    while (colNum > 0) {
      const rem = (colNum - 1) % 26;
      result = String.fromCharCode(65 + rem) + result;
      colNum = Math.floor((colNum - 1) / 26);
    }
    return result;
  }

  /** Leagues with their settings and seasons, one row per season, so an import can restore them. */
  private addLeagueWorksheet(workbook: Workbook, leagues: League[]): void {
    const worksheet = workbook.addWorksheet(LEAGUE_SHEET_NAME);
    const headers = [
      'League',
      'Type',
      'Season',
      'Season Start',
      'Season End',
      'Finished',
      'Sanctioned',
      'Handicap Basis',
      'Handicap %',
      'Handicap Max',
      'Starting Average',
      'Note',
      'Needs Setup',
    ];
    const rows = leagues.flatMap((league) => {
      const settings: Record<string, ExcelCellValue> = {
        League: league.name,
        Type: league.type === 'tournament' ? 'Tournament' : 'League',
        Finished: league.finished ? 'true' : '',
        Sanctioned: league.sanctioned ? 'true' : '',
        Note: league.note ?? '',
        'Needs Setup': league.needsReview ? 'true' : '',
      };
      const handicapCells = (handicap?: HandicapRule): Record<string, ExcelCellValue> => ({
        'Handicap Basis': handicap?.basis ?? '',
        'Handicap %': handicap?.percentage ?? '',
        'Handicap Max': handicap?.max ?? '',
        'Starting Average': handicap?.startingAverage ?? '',
      });
      if (league.seasons.length === 0) return [{ ...settings, ...handicapCells(league.handicap), Season: '', 'Season Start': '', 'Season End': '' }];
      return league.seasons.map((season) => ({
        ...settings,
        ...handicapCells(season.handicap),
        Season: season.name,
        'Season Start': toDateInput(season.start),
        'Season End': season.end === undefined ? '' : toDateInput(season.end),
      }));
    });
    this.addTable(worksheet, 'LeagueTable', 'A1', headers, rows);
    this.addHeaderNotes(worksheet, 1, this.getLeagueNotes());
    this.setColumnWidths(worksheet, headers, rows, 1);
  }

  private getLeagueNotes(): Record<string, string> {
    return {
      League: 'League or tournament name, as used in the League column of the game history. One row per season; repeat the name for each.',
      Type: 'League or Tournament. Tournaments have no seasons.',
      Season: 'Optional. Season name, e.g. 2026/27. Leave empty to name it after the start date.',
      'Season Start':
        'Optional. Day the season starts, as YYYY-MM-DD. Leave empty for a league without seasons. The first season also takes all earlier games.',
      'Season End':
        'Optional. Last day of the season, as YYYY-MM-DD. Leave empty for a season that runs until the next one starts. Later games are in no season.',
      Finished: 'Boolean value: true or false. Finished events are not offered when adding games.',
      Sanctioned: 'Boolean value: true or false.',
      'Handicap Basis':
        'Optional. Handicap is (basis - average) x percentage. Each season has its own; leave the handicap columns empty for scratch.',
      'Handicap %': 'Optional. Handicap percentage, 0-100.',
      'Handicap Max': 'Optional. Highest handicap given.',
      'Starting Average': 'Optional. Average used for the handicap until there is one in this season; without it the first day uses its own average.',
      Note: 'Optional free-text note.',
      'Needs Setup':
        'Boolean value: true or false. True for leagues carried over from before seasons that have not been set up yet; the app asks to set them up.',
    };
  }

  /** The leagues with the example league of the sample game added, for the import template. */
  private withSampleLeague(leagues: League[]): League[] {
    const sample = this.createSampleGame().league!;
    if (leagues.some((league) => league.name === sample)) return leagues;
    const start = startOfDay(this.createSampleGame().date);
    return [...leagues, createLeague(sample, 'league', [{ id: newSeasonId(), name: defaultSeasonName(start), start }])];
  }

  /** Leagues from the rows of the leagues sheet (settings from a league's first row, handicap from each season's); rows without a usable start add no season. */
  private readLeagueRows(rows: ExcelRow[]): League[] {
    const leagues = new Map<string, League>();
    const text = (value: ExcelCellValue | undefined) => String(value ?? '').trim();
    const number = (value: ExcelCellValue | undefined) => (typeof value === 'number' ? value : parseNumber(text(value)));
    // Excel keeps dates as UTC midnight; the day is what counts, in local time
    const day = (value: ExcelCellValue | undefined) =>
      value instanceof Date ? new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()).getTime() : fromDateInput(text(value));
    for (const row of rows) {
      const name = text(row['League']);
      if (!name) continue;
      let league = leagues.get(name);
      if (!league) {
        league = createLeague(name, text(row['Type']).toLowerCase() === 'tournament' ? 'tournament' : 'league');
        if (text(row['Finished']).toLowerCase() === 'true') league.finished = true;
        if (text(row['Sanctioned']).toLowerCase() === 'true') league.sanctioned = true;
        if (text(row['Note'])) league.note = text(row['Note']);
        if (text(row['Needs Setup']).toLowerCase() === 'true') league.needsReview = true;
      }
      const handicap = normalizeHandicap({
        basis: number(row['Handicap Basis']),
        percentage: number(row['Handicap %']),
        max: number(row['Handicap Max']),
        startingAverage: number(row['Starting Average']),
      });
      const start = day(row['Season Start']);
      if (start !== undefined && league.type === 'league') {
        const seasonName = text(row['Season']) || defaultSeasonName(start);
        // missing in files from before seasons had an end
        const end = day(row['Season End']);
        const season = {
          id: newSeasonId(),
          name: seasonName,
          start,
          ...(end !== undefined && end >= start && { end }),
          ...(handicap && { handicap }),
        };
        league.seasons = sortSeasons([...league.seasons, season]);
        // the seasons have their own
        delete league.handicap;
      } else if (handicap && league.seasons.length === 0) {
        league.handicap ??= handicap;
      }
      leagues.set(name, league);
    }
    return [...leagues.values()];
  }

  /** A sheet's rows by their header (the first row), header row included as the first entry. */
  private worksheetRows(worksheet: Worksheet): ExcelRow[] {
    const rows: ExcelRow[] = [];
    worksheet.eachRow((row) => {
      const rowData: Record<string, any> = {};
      row.eachCell((cell, colNumber) => {
        rowData[worksheet.getRow(1).getCell(colNumber).value as string] = cell.value;
      });
      rows.push(rowData);
    });
    return rows;
  }

  private async loadWorkbook(file: File): Promise<Workbook> {
    const ExcelJS = await this.loadExcelJs();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await this.fileToBuffer(file));
    return workbook;
  }

  private addTable(worksheet: Worksheet, name: string, ref: string, headers: string[], rows: Record<string, ExcelCellValue>[]): void {
    worksheet.addTable({
      name,
      ref,
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium1', showRowStripes: true },
      columns: headers.map((header) => ({ name: header })),
      rows: rows.map((row) => headers.map((header) => row[header])),
    });
  }

  private setColumnWidths(worksheet: Worksheet, headers: string[], data: Record<string, ExcelCellValue>[], startIndex: number): void {
    headers.forEach((header, index) => {
      const maxContentLength = Math.max(header.length, ...data.map((row) => (row[header] ?? '').toString().length));
      worksheet.getColumn(startIndex + index).width = maxContentLength + 1;
    });
  }

  private fileToBuffer(file: File): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event: ProgressEvent<FileReader>) => resolve(event.target?.result as ArrayBuffer);
      reader.onerror = (err) => {
        console.error('Error reading file:', err);
        reject(err);
      };
      reader.readAsArrayBuffer(file);
    });
  }

  private createSampleGame(): Game {
    return {
      gameId: '1775331174465_1u39gi6',
      date: 1775331174465,
      frames: [
        {
          frameIndex: 1,
          throws: [
            { value: 9, throwIndex: 1, pinsLeftStanding: [10], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 1, throwIndex: 2, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
        { frameIndex: 2, throws: [{ value: 10, throwIndex: 1, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } }] },
        { frameIndex: 3, throws: [{ value: 10, throwIndex: 1, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } }] },
        {
          frameIndex: 4,
          throws: [
            { value: 8, throwIndex: 1, pinsLeftStanding: [7, 10], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 9, throwIndex: 2, pinsLeftStanding: [5], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
        {
          frameIndex: 5,
          throws: [
            { value: 9, throwIndex: 1, pinsLeftStanding: [10], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 9, throwIndex: 2, pinsLeftStanding: [3], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
        {
          frameIndex: 6,
          throws: [
            { value: 8, throwIndex: 1, pinsLeftStanding: [8, 10], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 9, throwIndex: 2, pinsLeftStanding: [2], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
        {
          frameIndex: 7,
          throws: [
            { value: 3, throwIndex: 1, pinsLeftStanding: [4, 6, 7, 8, 9, 10, 2], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 4, throwIndex: 2, pinsLeftStanding: [6, 10, 2], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
        { frameIndex: 8, throws: [{ value: 10, throwIndex: 1, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } }] },
        { frameIndex: 9, throws: [{ value: 10, throwIndex: 1, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } }] },
        {
          frameIndex: 10,
          throws: [
            { value: 10, throwIndex: 1, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 10, throwIndex: 2, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } },
            { value: 10, throwIndex: 3, pinsLeftStanding: [], ball: { name: 'Rocket A.I.', weight: '15' } },
          ],
        },
      ],
      frameScores: [20, 40, 60, 77, 95, 112, 119, 149, 179, 209],
      totalScore: 209,
      isClean: false,
      isPerfect: false,
      isPractice: false,
      isPinMode: true,
      league: 'Example League',
      note: 'Example note',
      patterns: ['2000 PWBA Foundation Games Plastic Ball Pattern', '2003 EBT Vienna Open'],
      balls: [{ name: 'Rocket A.I.', weight: '15' }],
    };
  }

  /**
   * exceljs (with its jszip dependency) is ~900KB and was landing in the
   * eagerly-loaded startup bundle, because CloudSyncService — constructed by an
   * app initializer — injects this service. Import/export is a rare, explicit
   * user action, so the library is fetched on first use instead and cached for
   * subsequent calls.
   */
  private loadExcelJs(): Promise<typeof import('exceljs')> {
    this.#excelJs ??= import('exceljs').then((module) => {
      // exceljs is CommonJS, so the namespace may wrap the real exports in `default`.
      const commonJsExport = (module as { default?: typeof import('exceljs') }).default;
      return commonJsExport ?? module;
    });
    return this.#excelJs;
  }
}
