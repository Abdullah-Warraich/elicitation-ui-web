import { Component, OnInit } from "@angular/core";
import { Language } from "../../shared/model/language.enum";
import { Router } from "@angular/router";
import { TaskService } from "../../shared/service/task.service";
import { DataStorageService } from "../../shared/service/data.storage.service";
import { RecordingService } from "../../shared/service/recording.service";

@Component({
    selector: "app-acknowledgement",
    templateUrl: "./acknowledgement.component.html",
    styleUrls: ["./acknowledgement.component.scss"],
})
export class AcknowledgementComponent implements OnInit {
    language: Language = this.taskService.chosenLanguage;
    private hasDownloaded = false;

    protected readonly Language = Language;

    constructor(
        private router: Router,
        private taskService: TaskService,
        private dataStorageService: DataStorageService,
        private recordingService: RecordingService,
    ) {}

    async ngOnInit() {
        try {
            if (!this.recordingService.recordingNotSupported()) {
                // Waits until recording stops and saves `${participantId}_recording.webm` into DataStorageService
                await this.recordingService.stopRecording();
            }
            this.triggerZipDownload();
        } catch (error) {
            console.error("Fehler beim Stoppen der Aufnahme", error);
            this.triggerZipDownload();
        }
    }

    private triggerZipDownload() {
        if (this.hasDownloaded) {
            return;
        }
        this.hasDownloaded = true;

        const id = this.dataStorageService.participantId;
        const fileName = this.language === Language.GERMAN ? `GERMAN_${id}` : `ENGLISH_${id}`;
        this.dataStorageService.downloadAllData(fileName);
    }

    clickRestart() {
        this.recordingService.cancelRecording();
        this.router.navigate(["/welcome"]);
    }
}