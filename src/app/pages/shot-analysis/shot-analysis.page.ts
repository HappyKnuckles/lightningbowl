import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, ElementRef, inject, OnDestroy, signal, untracked, viewChild } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { ModalController, RangeCustomEvent } from '@ionic/angular';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonMenuButton,
  IonModal,
  IonNote,
  IonProgressBar,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowUndoOutline, folderOpenOutline, radioOutline, refreshOutline, sparklesOutline, videocamOutline } from 'ionicons/icons';

import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { Pattern } from 'src/app/core/models/pattern.model';
import { Handedness, NormalizedPoint, ShotAnalysisResult } from 'src/app/core/models/shot-analysis.model';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { LiveShotService } from 'src/app/core/services/live-shot/live-shot.service';
import { PatternService } from 'src/app/core/services/pattern/pattern.service';
import { ShotAnalysisService } from 'src/app/core/services/shot-analysis/shot-analysis.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import {
  buildCalibration,
  CALIBRATION_STEPS,
  normalizePoint,
  validateCalibration,
} from 'src/app/core/utils/shot-analysis-utils/display/calibration.utils';
import { loupeSourceRect } from 'src/app/core/utils/shot-analysis-utils/display/lane-drawing.utils';
import { shotMetricRows } from 'src/app/core/utils/shot-analysis-utils/display/metrics.utils';
import { patternRatioColor, withPatternRows } from 'src/app/core/utils/shot-analysis-utils/display/pattern-overlay.utils';
import { findLaneCornersInVideo } from 'src/app/core/utils/shot-analysis-utils/tracking/lane-detection.utils';
import { loadOpenCv } from 'src/app/core/utils/shot-analysis-utils/video/opencv.utils';
import { clampTrimWindow, defaultTrimWindow, MAX_SHOT_WINDOW_S, TrimWindow } from 'src/app/core/utils/shot-analysis-utils/video/trim.utils';
import { GenericTypeaheadComponent } from 'src/app/shared/components/generic-typeahead/generic-typeahead.component';
import { ShotLaneComponent } from 'src/app/shared/components/shot-lane/shot-lane.component';

type Step = 'pick' | 'calibrate' | 'analyzing' | 'result' | 'live';

const HANDEDNESS_STORAGE_KEY = 'shot-analysis-handedness';
/** Title of the last pattern picked, so the next shot starts on the same lane conditions. */
const PATTERN_STORAGE_KEY = 'shot-analysis-pattern';
/** Touch tolerance around a placed corner, in screen pixels. */
const HIT_RADIUS_PX = 28;
/** Part of the frame width the magnifier shows. */
const LOUPE_FRACTION = 0.07;
const LOUPE_CSS_PX = 112;

/**
 * Video shot analysis: record or pick a video, mark the lane corners on one frame,
 * track the ball on this device, and show the path and metrics LaneTrax-style.
 */
@Component({
  selector: 'app-shot-analysis',
  templateUrl: './shot-analysis.page.html',
  styleUrls: ['./shot-analysis.page.scss'],
  providers: [ModalController],
  imports: [
    IonButton,
    IonButtons,
    IonCard,
    IonCardContent,
    IonChip,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonMenuButton,
    IonModal,
    IonNote,
    IonProgressBar,
    IonRange,
    IonSegment,
    IonSegmentButton,
    IonSpinner,
    IonText,
    IonTitle,
    IonToolbar,
    NgTemplateOutlet,
    GenericTypeaheadComponent,
    ShotLaneComponent,
  ],
})
export class ShotAnalysisPage implements OnDestroy {
  readonly #analysisService = inject(ShotAnalysisService);
  readonly #liveShots = inject(LiveShotService);
  readonly #toastService = inject(ToastService);
  readonly #patternService = inject(PatternService);
  readonly patternsStore = inject(PatternsStore);
  readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  readonly liveVideo = viewChild<ElementRef<HTMLVideoElement>>('liveVideo');
  readonly overlay = viewChild<ElementRef<SVGSVGElement>>('overlay');
  readonly loupeCanvas = viewChild<ElementRef<HTMLCanvasElement>>('loupe');
  /** Pattern the shot was bowled on, with its oil data; optional. */
  readonly pattern = signal<Pattern | null>(null);
  readonly patternTitles = computed(() => (this.pattern() ? [this.pattern()!.title] : []));

  readonly patternTitle = computed(() => this.pattern()?.title ?? 'No pattern');
  readonly patternDetail = computed(() => {
    const pattern = this.pattern();
    if (!pattern) {
      return 'Pick the pattern to see the oil';
    }
    return [pattern.distance, pattern.ratio, pattern.volume ? `${pattern.volume} mL` : undefined].filter(Boolean).join(' · ');
  });
  readonly patternColor = computed(() => {
    const pattern = this.pattern();
    return pattern ? patternRatioColor(pattern.ratio) : null;
  });
  readonly points = signal<NormalizedPoint[]>([]);

  /** Looking for the lane on the marking frame, right after a video is picked. */
  readonly findingLane = signal(false);
  readonly instruction = computed(() =>
    this.findingLane() ? 'Finding the lane…' : (CALIBRATION_STEPS[this.points().length]?.label ?? 'Lane marked. Drag a corner to adjust it.'),
  );
  readonly calibrationError = computed(() => validateCalibration(this.points()));
  readonly canAnalyze = computed(() => this.points().length === CALIBRATION_STEPS.length && this.calibrationError() === null);
  readonly frameSize = signal<{ height: number; width: number } | null>(null);
  readonly viewBox = computed(() => {
    const size = this.frameSize();
    return size ? `0 0 ${size.width} ${size.height}` : '0 0 1 1';
  });
  readonly markerRadius = computed(() => (this.frameSize()?.width ?? 1000) * 0.012);
  readonly overlayPoints = computed(() => {
    const size = this.frameSize();
    if (!size) {
      return [];
    }
    return this.points().map((p, i) => ({ index: i, x: p[0] * size.width, y: p[1] * size.height, label: CALIBRATION_STEPS[i].short }));
  });
  /** Lane outline through the corners placed so far: foul line, then the edges, then the pin end. */
  readonly outline = computed(() => {
    const p = this.overlayPoints();
    const segments: [number, number][] = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ];
    return segments.filter(([a, b]) => p[a] && p[b]).map(([a, b]) => ({ key: `${a}-${b}`, x1: p[a].x, y1: p[a].y, x2: p[b].x, y2: p[b].y }));
  });
  /** Share of the shot tracked so far (0–1). */
  readonly progress = signal(0);
  readonly progressPercent = computed(() => Math.round(this.progress() * 100));
  readonly result = signal<ShotAnalysisResult | null>(null);

  readonly trackedRange = computed(() => {
    const result = this.result();
    return result ? `Tracked from ${Math.round(result.trackedFromFt)} to ${Math.round(result.trackedToFt)} ft` : '';
  });

  readonly metricRows = computed(() => {
    const result = this.result();
    if (!result) {
      return [];
    }
    const rows = shotMetricRows(result);
    const pattern = this.pattern();
    return pattern ? withPatternRows(rows, result, pattern) : rows;
  });
  /** Part of the video that is analysed; the corners are marked on a frame inside it. */
  readonly trimWindow = signal<TrimWindow>({ startS: 0, endS: 0 });

  readonly trimValue = computed(() => ({ lower: this.trimWindow().startS, upper: this.trimWindow().endS }));
  readonly trimLabel = computed(() => {
    const { startS, endS } = this.trimWindow();
    return `${startS.toFixed(1)}–${endS.toFixed(1)} s (${(endS - startS).toFixed(1)} s)`;
  });
  readonly videoUrl = signal<string | null>(null);
  /**
   * What the video elements load. Safari on iOS keeps a paused video black until it plays: the
   * media fragment makes it decode and show a frame right away (other browsers ignore it).
   */
  readonly videoSrc = computed(() => {
    const url = this.videoUrl();
    return url ? `${url}#t=0.001` : null;
  });
  /** The replay of the live shot that is open. */
  readonly replayUrl = signal<string | null>(null);
  readonly replaySrc = computed(() => this.replayUrl() ?? this.videoSrc());
  /** The camera picture the corners are marked on, once it is frozen. */
  readonly markedFrame = signal<ImageBitmap | null>(null);
  /** The live session's camera; null while it is off. */
  readonly camera = this.#liveShots.stream;
  readonly aiming = computed(() => this.camera() !== null && this.markedFrame() === null);
  readonly cameraDetail = computed(() => {
    const fps = this.#liveShots.frameRate();
    return fps >= 50 ? `Camera at ${fps} fps.` : `Camera at ${fps} fps. The rev rate needs 60 fps.`;
  });
  readonly watching = signal(false);
  readonly ballRolling = this.#liveShots.ballRolling;
  readonly liveStatus = computed(() => (this.ballRolling() ? 'Ball rolling' : this.watching() ? 'Watching the lane' : 'Getting ready…'));
  readonly liveShotRows = computed(() => {
    const shots = this.#liveShots.shots();
    return shots.map((shot, i) => ({
      analyzing: shot.status === 'analyzing',
      id: shot.id,
      ready: shot.status === 'done',
      summary: shot.result ? liveShotSummary(shot.result) : shot.status === 'failed' ? 'No ball path found' : 'Analyzing…',
      title: `Shot ${shots.length - i}`,
    }));
  });
  /** The numbers of the latest analyzed shot. */
  readonly latestRows = computed(() => {
    const latest = this.#liveShots.shots().find((shot) => shot.result);
    return latest ? shotMetricRows(latest.result!) : [];
  });
  readonly openShotId = signal<number | null>(null);
  readonly openShotTitle = computed(() => this.liveShotRows().find((shot) => shot.id === this.openShotId())?.title ?? '');
  readonly step = signal<Step>('pick');
  readonly duration = signal(0);
  readonly frameTime = signal(0);
  readonly handedness = signal<Handedness>(loadHandedness());
  readonly loupeVisible = signal(false);
  /** The magnifier sits in the corner away from the finger. */
  readonly loupeOnRight = signal(false);
  readonly patternTypeaheadConfig: TypeaheadConfig<Partial<Pattern>> = {
    ...inject(TypeaheadConfigService).partialPattern,
    title: 'Select Pattern',
    maxSelections: 1,
  };
  readonly liveSupported = this.#liveShots.isSupported();
  readonly maxWindowS = MAX_SHOT_WINDOW_S;
  readonly totalSteps = CALIBRATION_STEPS.length;
  readonly loupeCssPx = LOUPE_CSS_PX;

  #file: File | null = null;
  /** Stops the running analysis. */
  #abort: AbortController | null = null;
  #dragIndex: number | null = null;

  constructor() {
    // turned off here, or taken away by the system: back to the session's shots, if there are any
    let wasOn = false;
    effect(() => {
      const on = this.camera() !== null;
      if (wasOn && !on) untracked(() => this.#afterCamera());
      wasOn = on;
    });
    addIcons({ videocamOutline, folderOpenOutline, arrowUndoOutline, radioOutline, refreshOutline, sparklesOutline });
    const title = loadPatternTitle();
    if (title) {
      void this.#loadPattern(title);
    }
  }

  ngOnDestroy(): void {
    this.#liveShots.close();
    this.#liveShots.clear();
    this.#abort?.abort();
    this.#setVideo(null);
  }

  /** Tabs keep their pages: the camera must not stay on behind another one. The session's shots stay. */
  ionViewWillLeave(): void {
    this.#liveShots.close();
  }

  /** Opens the camera to aim it and mark the lane, for a new live session or to go on with the last one. */
  async openCamera(): Promise<void> {
    this.#setVideo(null);
    this.markedFrame.set(null);
    try {
      await this.#liveShots.openCamera();
    } catch (error) {
      console.error('Opening the camera failed:', error);
      this.#toastService.showToast(TOAST_MESSAGES.shotAnalysisCameraError, 'bug', true);
      return;
    }
    if (this.camera()) this.step.set('calibrate');
  }

  onCameraReady(): void {
    const video = this.video()?.nativeElement;
    if (video) this.frameSize.set({ width: video.videoWidth, height: video.videoHeight });
  }

  /** Stops the picture and looks for the lane on it. */
  async freezeCamera(): Promise<void> {
    const video = this.video()?.nativeElement;
    if (!video) return;
    video.pause();
    // the camera may have been turned since it opened
    this.onCameraReady();
    this.markedFrame.set(await createImageBitmap(video));
    await this.#placeLaneCorners(video);
  }

  startLive(): void {
    if (!this.canAnalyze()) return;
    this.watching.set(false);
    this.step.set('live');
  }

  async onLiveVideoReady(): Promise<void> {
    const video = this.liveVideo()?.nativeElement;
    const calibration = buildCalibration(this.points(), 0);
    const markedFrame = this.markedFrame();
    if (!video || !calibration || !markedFrame) return;
    try {
      await this.#liveShots.start(video, { calibration, handedness: this.handedness(), markedFrame });
      this.watching.set(true);
    } catch (error) {
      console.error('Starting the live session failed:', error);
      this.#toastService.showToast(TOAST_MESSAGES.shotAnalysisLiveUnsupported, 'bug', true);
      this.endLive();
    }
  }

  /** The tripod was moved: the same session goes on with the lane marked again. */
  remarkLive(): void {
    void this.openCamera();
  }

  endLive(): void {
    this.#liveShots.close();
  }

  openLiveShot(id: number): void {
    const shot = this.#liveShots.shots().find((s) => s.id === id);
    if (!shot?.result) return;
    this.result.set(shot.result);
    if (shot.replay) {
      const { clip, startS, endS } = shot.replay;
      this.replayUrl.set(`${URL.createObjectURL(clip)}#t=${startS.toFixed(2)},${endS.toFixed(2)}`);
    }
    this.openShotId.set(id);
  }

  closeLiveShot(): void {
    this.openShotId.set(null);
    this.result.set(null);
    this.#clearReplay();
  }

  onVideoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.#setVideo(file);
    this.step.set('calibrate');
  }

  /**
   * In the app, videos are picked with the native picker: it hands over the original file. The file input
   * gets a re-encoded copy on iOS, at 30 fps however the shot was filmed (too few frames for the rev rate).
   */
  async chooseVideo(input: HTMLInputElement): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      input.click();
      return;
    }
    try {
      // skipTranscoding (the default) asks iOS for the file as it is stored
      const { files } = await FilePicker.pickVideos({ limit: 1, skipTranscoding: true });
      const picked = files[0];
      const url = picked?.webPath ?? (picked?.path ? Capacitor.convertFileSrc(picked.path) : null);
      if (!picked || !url) {
        return;
      }
      const blob = await (await fetch(url)).blob();
      this.#setVideo(new File([blob], picked.name, { type: picked.mimeType || blob.type }));
      this.step.set('calibrate');
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('canceled'))) {
        console.error('Picking a video failed:', error);
        this.#toastService.showToast(TOAST_MESSAGES.shotAnalysisVideoError, 'bug', true);
      }
    }
  }

  onMetadataLoaded(): void {
    const video = this.video()?.nativeElement;
    if (!video) {
      return;
    }
    this.frameSize.set({ width: video.videoWidth, height: video.videoHeight });
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    this.duration.set(duration);
    if (this.points().length === 0) {
      this.trimWindow.set(defaultTrimWindow(duration));
    }
    // Coming back to marking (e.g. after a failed analysis) returns to the frame the corners were placed on.
    const time = this.points().length > 0 ? this.frameTime() : Math.min(this.trimWindow().startS + 0.05, duration);
    this.frameTime.set(time);
    showFrame(video, time);
    if (this.points().length === 0) {
      void this.#placeLaneCorners(video);
    }
  }

  onVideoError(): void {
    this.#toastService.showToast(TOAST_MESSAGES.shotAnalysisVideoError, 'bug', true);
    this.startOver();
  }

  onScrub(event: RangeCustomEvent): void {
    const video = this.video()?.nativeElement;
    const value = event.detail.value;
    if (!video || typeof value !== 'number') {
      return;
    }
    video.currentTime = value;
    this.frameTime.set(value);
  }

  /** Dragging a trim knob shows that frame, so the shot's start and end can be found; marking then happens on it. */
  onTrim(event: RangeCustomEvent): void {
    const value = event.detail.value;
    const video = this.video()?.nativeElement;
    if (typeof value !== 'object' || !video) {
      return;
    }
    const previous = this.trimWindow();
    const next = clampTrimWindow({ startS: value.lower, endS: value.upper }, previous, this.duration());
    this.trimWindow.set(next);
    const time = next.startS !== previous.startS ? next.startS : next.endS;
    video.currentTime = time;
    this.frameTime.set(time);
  }

  async onPatternSelected(titles: string[]): Promise<void> {
    const title = titles[0];
    if (!title) {
      this.pattern.set(null);
      savePatternTitle(null);
      return;
    }
    await this.#loadPattern(title);
  }

  setHandedness(value: Handedness): void {
    this.handedness.set(value);
    try {
      localStorage.setItem(HANDEDNESS_STORAGE_KEY, value);
    } catch {
      // storage unavailable; the choice still applies to this session
    }
  }

  onPointerDown(event: PointerEvent): void {
    const point = this.#toFramePoint(event);
    if (!point) {
      return;
    }
    // While placing, every tap is the next corner: at the pins the lane is only a few screen pixels
    // wide, so "grab the corner near the finger" would grab the previous corner instead. Once all
    // corners are placed, a touch drags the nearest one; the new corner can be dragged while placing.
    if (this.points().length < CALIBRATION_STEPS.length) {
      this.#dragIndex = this.points().length;
      this.points.update((points) => [...points, point.normalized]);
    } else {
      const existing = this.#nearestPoint(point.x, point.y);
      if (existing === null) {
        return;
      }
      this.#dragIndex = existing;
    }
    try {
      // keep receiving moves when the finger leaves the overlay while dragging
      (event.currentTarget as Element).setPointerCapture(event.pointerId);
    } catch {
      // not an active pointer (synthetic events); dragging still works inside the overlay
    }
    this.#showLoupe(point.x, point.y, event);
  }

  onPointerMove(event: PointerEvent): void {
    if (this.#dragIndex === null) {
      return;
    }
    const point = this.#toFramePoint(event);
    if (!point) {
      return;
    }
    const index = this.#dragIndex;
    this.points.update((points) => points.map((p, i) => (i === index ? point.normalized : p)));
    this.#showLoupe(point.x, point.y, event);
  }

  onPointerUp(): void {
    this.#dragIndex = null;
    this.loupeVisible.set(false);
  }

  undoPoint(): void {
    this.points.update((points) => points.slice(0, -1));
  }

  resetPoints(): void {
    this.points.set([]);
  }

  async analyze(): Promise<void> {
    const calibration = buildCalibration(this.points(), this.frameTime());
    const file = this.#file;
    if (!calibration || !file || !this.canAnalyze()) {
      return;
    }
    this.video()?.nativeElement.pause();
    this.progress.set(0);
    this.step.set('analyzing');
    this.#abort?.abort();
    const abort = new AbortController();
    this.#abort = abort;

    const window = this.trimWindow();
    try {
      const result = await this.#analysisService.analyzeOnDevice(file, calibration, {
        handedness: this.handedness(),
        window: window.endS > window.startS ? window : undefined,
        signal: abort.signal,
        onProgress: (done) => this.progress.set(done),
      });
      if (!abort.signal.aborted) {
        this.result.set(result);
        this.step.set('result');
      }
    } catch (error) {
      // cancelled, or another video picked
      if (abort.signal.aborted) {
        return;
      }
      this.#toastService.showToast(error instanceof Error ? error.message : TOAST_MESSAGES.shotAnalysisError, 'bug', true);
      this.step.set('calibrate');
    } finally {
      if (this.#abort === abort) {
        this.#abort = null;
      }
    }
  }

  cancelAnalysis(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.step.set('calibrate');
  }

  /** Same video, marked again (e.g. when the corners were off). */
  remark(): void {
    this.result.set(null);
    this.step.set('calibrate');
  }

  startOver(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#liveShots.close();
    this.#liveShots.clear();
    this.markedFrame.set(null);
    this.#setVideo(null);
    this.#clearReplay();
    this.result.set(null);
    this.step.set('pick');
  }

  #afterCamera(): void {
    this.markedFrame.set(null);
    this.step.set(this.#liveShots.shots().length > 0 ? 'live' : 'pick');
  }

  #clearReplay(): void {
    const url = this.replayUrl();
    if (url) URL.revokeObjectURL(url.split('#')[0]);
    this.replayUrl.set(null);
  }

  #setVideo(file: File | null): void {
    const previous = this.videoUrl();
    if (previous) {
      URL.revokeObjectURL(previous);
    }
    this.#file = file;
    if (file) {
      // needed for finding the lane and for the analysis: loaded while the video opens
      void loadOpenCv().catch(() => undefined);
    }
    this.videoUrl.set(file ? URL.createObjectURL(file) : null);
    this.frameSize.set(null);
    this.duration.set(0);
    this.frameTime.set(0);
    this.trimWindow.set({ startS: 0, endS: 0 });
    this.points.set([]);
  }

  /**
   * Places the four corners on the lane found on the marking frame, for the bowler to correct by dragging.
   * Nothing is placed when no lane is found, or when the bowler started marking (or picked another video)
   * in the meantime: then the corners are tapped as before.
   */
  async #placeLaneCorners(video: HTMLVideoElement): Promise<void> {
    const file = this.#file;
    const marked = this.markedFrame();
    this.findingLane.set(true);
    try {
      await frameShown(video);
      const corners = await findLaneCornersInVideo(video);
      if (corners && validateCalibration(corners) === null && this.#file === file && this.markedFrame() === marked && this.points().length === 0) {
        this.points.set([...corners]);
      }
    } catch (error) {
      console.warn('Finding the lane failed:', error);
    } finally {
      if (this.#file === file) {
        this.findingLane.set(false);
      }
    }
  }

  /** The pointer position in video pixels (the overlay's viewBox), or null outside the frame. */
  #toFramePoint(event: PointerEvent): { normalized: NormalizedPoint; x: number; y: number } | null {
    const svg = this.overlay()?.nativeElement;
    const size = this.frameSize();
    const matrix = svg?.getScreenCTM();
    if (!svg || !size || !matrix) {
      return null;
    }
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const normalized = normalizePoint(local.x, local.y, size.width, size.height);
    return normalized ? { x: local.x, y: local.y, normalized } : null;
  }

  #nearestPoint(x: number, y: number): number | null {
    const scale = this.overlay()?.nativeElement.getScreenCTM()?.a ?? 1;
    const tolerance = HIT_RADIUS_PX / scale;
    let best: number | null = null;
    let bestDistance = tolerance;
    for (const p of this.overlayPoints()) {
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance <= bestDistance) {
        best = p.index;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** Draws the frame around the finger, magnified, so a corner can be placed precisely. */
  #showLoupe(x: number, y: number, event: PointerEvent): void {
    const video = this.video()?.nativeElement;
    const canvas = this.loupeCanvas()?.nativeElement;
    const size = this.frameSize();
    const ctx = canvas?.getContext('2d');
    if (!video || !canvas || !size || !ctx) {
      return;
    }
    const box = (event.currentTarget as Element | null)?.getBoundingClientRect();
    if (box) {
      this.loupeOnRight.set(event.clientX < box.left + box.width / 2);
    }
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(LOUPE_CSS_PX * dpr);
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const src = loupeSourceRect(x, y, size.width, size.height, size.width * LOUPE_FRACTION);
    ctx.drawImage(video, src.x, src.y, src.size, src.size, 0, 0, px, px);
    // crosshair at the finger's position inside the (possibly clamped) source square
    const cx = ((x - src.x) / src.size) * px;
    const cy = ((y - src.y) / src.size) * px;
    ctx.strokeStyle = '#ff2d55';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath();
    ctx.moveTo(cx - px * 0.15, cy);
    ctx.lineTo(cx + px * 0.15, cy);
    ctx.moveTo(cx, cy - px * 0.15);
    ctx.lineTo(cx, cy + px * 0.15);
    ctx.stroke();
    this.loupeVisible.set(true);
  }

  /** The picker's list carries no oil data, so the pattern is found by its title and loaded again, oil rows included, by id. */
  async #loadPattern(title: string): Promise<void> {
    const summary = await this.#patternService.findPatternByTitle(title);
    if (!summary?.id) return;
    const pattern = await this.#patternService.getPatternData(summary.id);
    if (pattern && (pattern.forwards_data?.length || pattern.reverse_data?.length)) {
      this.pattern.set(pattern);
      savePatternTitle(pattern.title);
    }
  }
}

/** A live shot in one line. */
function liveShotSummary({ metrics }: ShotAnalysisResult): string {
  return [
    metrics.speedMph !== undefined && `${metrics.speedMph.toFixed(1)} mph`,
    metrics.revRateRpm !== undefined && (metrics.revRateConfidence ?? 1) >= 0.5 && `${Math.round(metrics.revRateRpm)} rpm`,
    metrics.entryBoard !== undefined && `Board ${metrics.entryBoard.toFixed(1)} at the pins`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function loadPatternTitle(): string | null {
  try {
    return localStorage.getItem(PATTERN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function savePatternTitle(title: string | null): void {
  try {
    if (title) {
      localStorage.setItem(PATTERN_STORAGE_KEY, title);
    } else {
      localStorage.removeItem(PATTERN_STORAGE_KEY);
    }
  } catch {
    // storage unavailable; the pattern still applies to this session
  }
}

/**
 * Seeks a paused video and makes sure the frame is painted. iOS Safari only loads metadata for a
 * video that hasn't played, so a seek alone leaves it black there: a short muted play makes it decode.
 * When playing isn't allowed (e.g. Low Power Mode) the plain seek is all that's left.
 */
function showFrame(video: HTMLVideoElement, time: number): void {
  const seek = () => {
    video.currentTime = time;
  };
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    seek();
    return;
  }
  video.muted = true;
  const playing = video.play();
  if (!playing) {
    seek();
    return;
  }
  playing
    .then(() => {
      video.pause();
      seek();
    })
    .catch(seek);
}

function loadHandedness(): Handedness {
  try {
    return localStorage.getItem(HANDEDNESS_STORAGE_KEY) === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

/** Resolves once the video shows a decoded frame and isn't seeking (gives up after a few seconds). */
function frameShown(video: HTMLVideoElement, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve) => {
    const ready = () => !video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    if (ready()) {
      resolve();
      return;
    }
    const done = () => {
      if (!ready()) return;
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      video.removeEventListener('loadeddata', done);
      resolve();
    };
    const timer = setTimeout(() => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('loadeddata', done);
      resolve();
    }, timeoutMs);
    video.addEventListener('seeked', done);
    video.addEventListener('loadeddata', done);
  });
}
