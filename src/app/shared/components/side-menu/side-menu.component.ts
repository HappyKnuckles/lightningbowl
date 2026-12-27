import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Filesystem } from '@capacitor/filesystem';
import {
  AlertController,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonMenu,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
  MenuController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bowlingBallOutline, cameraOutline, cloudDownloadOutline, cloudUploadOutline, handRightOutline, personCircleOutline } from 'ionicons/icons';
import { filter } from 'rxjs/operators';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { ExcelService } from 'src/app/core/services/excel/excel.service';
import { ImportDispatcherService } from 'src/app/core/services/import/import-dispatcher.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { BowlersStore } from 'src/app/core/stores/bowlers.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { GameOcrImportComponent } from '../game-ocr-import/game-ocr-import.component';
import { LeagueSelectorComponent } from '../league-selector/league-selector.component';
import { InputCustomEvent } from '@ionic/angular/lazy';

/** Pages that own their toolbar start slot and therefore get no menu. */
const MENULESS_ROUTES = ['/tabs/arsenal', '/tabs/balls'];

@Component({
  selector: 'app-side-menu',
  templateUrl: './side-menu.component.html',
  styleUrls: ['./side-menu.component.scss'],
  imports: [
    IonInput,
    IonMenu,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    IonSelect,
    IonSelectOption,
    GameOcrImportComponent,
    LeagueSelectorComponent,
  ],
})
export class SideMenuComponent {
  readonly isDisabled = signal(false);

  ballsStore = inject(BallsStore);
  settingsStore = inject(SettingsStore);

  @ViewChild(GameOcrImportComponent, { static: true }) ocrImport!: GameOcrImportComponent;
  @ViewChild('import', { static: true }) fileImport!: ElementRef<HTMLInputElement>;

  private gamesStore = inject(GamesStore);
  private loadingService = inject(LoadingService);
  private excelService = inject(ExcelService);
  private importDispatcherService = inject(ImportDispatcherService);
  private toastService = inject(ToastService);
  private alertController = inject(AlertController);
  private menuController = inject(MenuController);
  private router = inject(Router);
  private appFacade = inject(AppFacade);
  bowlersStore = inject(BowlersStore);

  constructor() {
    addIcons({ cameraOutline, cloudUploadOutline, cloudDownloadOutline, personCircleOutline, bowlingBallOutline, handRightOutline });

    this.updateDisabledState();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.updateDisabledState());
  }

  /** Renames the active bowler, unless another bowler has that name (the game filter goes by name). */
  async changeName(event: InputCustomEvent): Promise<void> {
    const name = event.detail.value?.trim();
    const bowler = this.bowlersStore.activeBowler();
    if (!name || !bowler || name === bowler.name) return;

    const taken = this.bowlersStore.bowlers().some((other) => other !== bowler && other.name.toLowerCase() === name.toLowerCase());
    if (taken) {
      event.target.value = bowler.name;
      this.toastService.showToast(TOAST_MESSAGES.bowlerNameTaken, 'bug', true);
      return;
    }
    await this.appFacade.renameBowler(bowler, name);
  }

  async scanScoreboard(): Promise<void> {
    const opened = await this.ocrImport.open();
    if (opened) {
      await this.menuController.close();
    }
  }

  async openFileInput(): Promise<void> {
    if (this.gamesStore.games().length === 0) {
      await this.presentImportInfoAlert();
      return;
    }

    this.fileImport.nativeElement.click();
  }

  async handleFileUpload(): Promise<void> {
    try {
      const input = this.fileImport.nativeElement;
      if (!input.files || input.files.length === 0) return;

      await this.menuController.close();
      this.loadingService.setLoading(true);
      const file = input.files[0];
      const importResult = await this.importDispatcherService.importFromFile(file);

      if (importResult.type === 'pinpal') {
        this.toastService.showToast(`${TOAST_MESSAGES.pinpalImportSuccess} (${importResult.importedGames} games)`, 'checkmark-outline');
      } else {
        this.toastService.showToast(TOAST_MESSAGES.excelFileUploadSuccess, 'checkmark-outline');
      }
    } catch {
      this.toastService.showToast(TOAST_MESSAGES.unexpectedError, 'bug', true);
    } finally {
      const input = this.fileImport.nativeElement;
      input.value = '';
      this.loadingService.setLoading(false);
    }
  }

  async exportToExcel(): Promise<void> {
    void this.menuController.close();

    try {
      const result = await this.excelService.exportToExcel();
      switch (result) {
        case 'success':
          this.toastService.showToast(TOAST_MESSAGES.excelFileDownloadSuccess, 'checkmark-outline');
          break;
        case 'permission-denied':
          await this.showPermissionDeniedAlert();
          break;
        case 'cancelled':
          // User dismissed the share sheet without saving/sending it anywhere — nothing to report.
          break;
      }
    } catch (error) {
      this.toastService.showToast(TOAST_MESSAGES.excelFileDownloadError, 'bug', true);
      console.error('Error exporting to Excel:', error);
    }
  }

  savePinInputMode(pinMode: string): void {
    this.settingsStore.savePinInputMode(pinMode);
  }

  saveBallTracking(tracking: string): void {
    this.settingsStore.saveBallTracking(tracking);
  }

  saveHandedness(handedness: string): void {
    this.settingsStore.saveHandedness(handedness);
  }

  private updateDisabledState(): void {
    const path = this.router.url.split('?')[0];
    this.isDisabled.set(MENULESS_ROUTES.includes(path));
  }

  private async presentImportInfoAlert(): Promise<void> {
    const importInfoAlert = await this.alertController.create({
      header: 'Info',
      message: 'You can import files from PinPal or our custom Excel file.',
      buttons: [
        {
          text: 'Continue',
          role: 'confirm',
          handler: () => {
            this.fileImport.nativeElement.click();
          },
        },
        {
          text: 'Download .XLSX template',
          role: 'cancel',
          handler: () => {
            this.exportToExcel();
          },
        },
      ],
    });
    await importInfoAlert.present();
  }

  private async showPermissionDeniedAlert(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Permission Denied',
      message: 'To save to Gamedata.xlsx, you need to give permissions!',
      buttons: [
        {
          text: 'Cancel',
          role: 'cancel',
        },
        {
          text: 'Try again',
          handler: async () => {
            const permissionRequestResult = await Filesystem.requestPermissions();
            if (permissionRequestResult.publicStorage === 'granted') {
              this.exportToExcel();
            }
          },
        },
      ],
    });
    await alert.present();
  }
}
