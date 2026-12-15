import { Injectable } from "@angular/core";
import { saveAs } from "file-saver";
import * as JSZip from "jszip";

@Injectable({
    providedIn: "root",
})
export class DataStorageService {
    private dataStore: { [key: string]: any } = {};

    // One ID per participant run. Same 6-digit format as before.
    private participantIdValue: string = DataStorageService.newId();

    get participantId(): string {
        return this.participantIdValue;
    }

    private static newId(): string {
        return String(Math.floor(100000 + Math.random() * 900000));
    }

    public saveData(key: string, data: any): void {
        this.dataStore[key] = data;
        console.log(`Saved data for key: ${key}, size: ${data.size}`);
    }

    // Called by the welcome page: new run, new participant, new ID
    public clearData(): void {
        this.dataStore = {};
        this.participantIdValue = DataStorageService.newId();
    }

    downloadAllData(fileName: string) {
        const zip = new JSZip();

        Object.keys(this.dataStore).forEach((key) => {
            zip.file(key, this.dataStore[key], { binary: true });
        });

        // The caller still passes something like "ENGLISH_582112". Keep the label,
        // but always use this service's own ID, so the zip name matches the files inside.
        const label = fileName.replace(/_\d+$/, "");

        zip.generateAsync({ type: "blob" }).then((content) => {
            saveAs(content, `${label}_${this.participantId}_DATA.zip`);
        });
    }
}