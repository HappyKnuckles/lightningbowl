import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Filesystem } from '@capacitor/filesystem';
import {
  AlertController,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonMenu,
  IonMenuToggle,
  IonSelect,
  IonSelectOption,
  MenuController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bowlingBallOutline,
  cameraOutline,
  cloudDownloadOutline,
  cloudUploadOutline,
  gameControllerOutline,
  handRightOutline,
  mapOutline,
  personCircleOutline,
  scaleOutline,
  settingsOutline,
} from 'ionicons/icons';
import { filter } from 'rxjs/operators';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { ExcelService } from 'src/app/core/services/excel/excel.service';
import { ImportDispatcherService } from 'src/app/core/services/import/import-dispatcher.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { GameOcrImportComponent } from '../game-ocr-import/game-ocr-import.component';
import { LeagueSelectorComponent } from '../league-selector/league-selector.component';
import { UserService } from 'src/app/core/services/user/user.service';
import { InputCustomEvent } from '@ionic/angular/lazy';

/** Pages that own their toolbar start slot and therefore get no menu. */
const MENULESS_ROUTES = ['/tabs/arsenal', '/tabs/balls'];

type MenuAction = 'scan' | 'import' | 'export';

/** A menu line: a page to open, or one of the menu's own actions. */
interface MenuEntry {
  label: string;
  path?: string;
  action?: MenuAction;
  icon?: string;
  src?: string;
}

/** Everything beyond the four tabs, grouped the way a bowler looks for it. */
const NAV_GROUPS: { title: string; entries: MenuEntry[] }[] = [
  {
    title: 'Equipment',
    entries: [
      { path: '/tabs/arsenal', label: 'Arsenal', src: 'assets/svg/ball-bag-svgrepo-com.svg' },
      { path: '/tabs/balls', label: 'Ball Library', icon: 'bowling-ball-outline' },
      { path: '/tabs/ball-comparison', label: 'Ball Comparison', icon: 'scale-outline' },
    ],
  },
  {
    title: 'Lanes',
    entries: [
      { path: '/tabs/pattern', label: 'Pattern Library', src: 'assets/svg/lane.svg' },
      { path: '/tabs/map', label: 'Map', icon: 'map-outline' },
    ],
  },
  {
    title: 'Data',
    entries: [
      { action: 'scan', label: 'Scan Scoreboard', icon: 'camera-outline' },
      { action: 'import', label: 'Import File', icon: 'cloud-upload-outline' },
      { action: 'export', label: 'Export to Excel', icon: 'cloud-download-outline' },
    ],
  },
  {
    title: 'App',
    entries: [
      { path: '/tabs/minigame', label: 'Minigame', icon: 'game-controller-outline' },
      { path: '/tabs/settings', label: 'Settings', icon: 'settings-outline' },
    ],
  },
];

@Component({
  selector: 'app-side-menu',
  templateUrl: './side-menu.component.html',
  styleUrls: ['./side-menu.component.scss'],
  imports: [
    IonInput,
    IonMenu,
    IonContent,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    IonListHeader,
    IonMenuToggle,
    IonSelect,
    IonSelectOption,
    GameOcrImportComponent,
    LeagueSelectorComponent,
    RouterLink,
    RouterLinkActive,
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
  userService = inject(UserService);

  readonly navGroups = NAV_GROUPS;

  constructor() {
    addIcons({
      cameraOutline,
      cloudUploadOutline,
      cloudDownloadOutline,
      personCircleOutline,
      bowlingBallOutline,
      handRightOutline,
      scaleOutline,
      mapOutline,
      gameControllerOutline,
      settingsOutline,
    });

    this.updateDisabledState();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.updateDisabledState());
  }

  runAction(action: MenuAction | undefined): void {
    switch (action) {
      case 'scan':
        void this.scanScoreboard();
        break;
      case 'import':
        void this.openFileInput();
        break;
      case 'export':
        void this.exportToExcel();
        break;
    }
  }

  changeName(event: InputCustomEvent): void {
    const username = event.detail.value;
    if (username) {
      this.userService.setUsername(username);
    }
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
