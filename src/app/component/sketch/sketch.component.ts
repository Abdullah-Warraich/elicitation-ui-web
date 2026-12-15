import { TaskService } from "../../shared/service/task.service";
import { Task } from "../../shared/model/task";
import { Language } from "../../shared/model/language.enum";
import { Group } from "../../shared/model/group.enum";
import { ActivatedRoute } from "@angular/router";
import { DataStorageService } from "../../shared/service/data.storage.service";
import { MessageService } from "../../shared/service/message.service";
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from "@angular/core";

type Line = Array<{ x: number; y: number }>;

@Component({
    selector: "app-sketch",
    templateUrl: "./sketch.component.html",
    styleUrls: ["./sketch.component.scss"],
})
export class SketchComponent implements OnInit, OnDestroy {
    @ViewChild("backgroundImage") backgroundImage!: ElementRef;
    @ViewChild("drawingCanvas", { static: false }) drawingCanvas!: ElementRef;

    // Background image of the real tasks. Change the file name here if needed.
    backgroundImageUrl = "./assets/SS2.png";
    // Background image of the practice tasks (generic shapes)
    practiceImageUrl = "./assets/practice_shapes.png";
    currentBackgroundImage = this.backgroundImageUrl;

    // Practice mode (Group.P): shows a banner and uses the practice image
    isPractice = false;
    practiceTotal = 0;

    // Drawings are kept under the key "sheet1" so the saved JSON keeps its familiar shape
    currentSheet: string = "sheet1";
    sheetDrawings: { [sheet: string]: Line[] } = {
        sheet1: [],
    };

    // Real pixel size of the image (filled in from the image itself, see loadSheetDimensions)
    private sheetOriginalDimensions: { [key: string]: { width: number; height: number } } = {
        sheet1: { width: 1150, height: 1500 },
    };

    private lastSavedDrawings: { [sheet: string]: any[] } = { sheet1: [] };
    private saveInterval: any = null;
    private screenshotInProgress: boolean = false;
    private screenshotQueue: Array<{
        sheetName: string;
        fileName: string;
        exactName?: string;
        timestamp: number;
        resolve: Function;
        reject: Function;
    }> = [];

    private beforeUnloadHandler = () => {
        this.persistAllDrawings();
    };

    canvas: HTMLCanvasElement | null = null;
    context: CanvasRenderingContext2D | null = null;
    drawing = false;

    capturedLines: Line[] = [];
    currentLine: { x: number; y: number }[] = [];

    tasks: Task[] | undefined;
    currentTask: Task | undefined;

    protected readonly Language = Language;

    constructor(
        private taskService: TaskService,
        private route: ActivatedRoute,
        private dataStorageService: DataStorageService,
        private messageService: MessageService,
    ) {}

    /* ------------------------------------------------------------------ */
    /* Lifecycle                                                          */
    /* ------------------------------------------------------------------ */

    ngOnInit() {
        this.capturedLines = [];
        this.tasks = this.taskService.loadedTasks;
        const taskNumber = +this.route.snapshot.params["taskNumber"];
        this.currentTask = this.tasks?.find((task) => task.taskNumber === taskNumber);

        if (this.currentTask) {
            console.log("Current Task: ", this.currentTask.id);
            this.currentTask.startTimeWatching = new Date();
        } else {
            this.messageService.taskNotFound();
        }

        // Practice tasks (Group.P) use their own generic image and show a banner
        this.isPractice = this.currentTask?.group === Group.P;
        this.practiceTotal = (this.tasks ?? []).filter((task) => task.group === Group.P).length;
        if (this.isPractice) {
            this.backgroundImageUrl = this.practiceImageUrl;
            this.currentBackgroundImage = this.practiceImageUrl;
        }

        // Read the real pixel size of the image so nothing gets stretched
        this.loadSheetDimensions().then(() => {
            if (this.canvas) {
                this.onImageLoad(); // re-apply the correct canvas size
            }
        });

        // Automatic backup every 10 seconds
        this.saveInterval = setInterval(() => {
            this.backupAllDrawings();
        }, 10000);

        window.addEventListener("beforeunload", this.beforeUnloadHandler);
    }

    ngOnDestroy() {
        if (this.saveInterval) {
            clearInterval(this.saveInterval);
        }
        this.persistAllDrawings();
        window.removeEventListener("beforeunload", this.beforeUnloadHandler);
    }

    // Text of the banner above the practice tasks
    get practiceBannerText(): string {
        const n = this.currentTask?.taskNumber ?? 1;
        if (this.currentTask?.language === Language.GERMAN) {
            return `ÜBUNG – Aufgabe ${n} von ${this.practiceTotal}. Es gibt keine richtigen oder falschen Antworten. Bitte denken Sie laut.`;
        }
        return `PRACTICE – Task ${n} of ${this.practiceTotal}. There are no right or wrong answers. Please think aloud.`;
    }

    /* ------------------------------------------------------------------ */
    /* Image and canvas setup                                             */
    /* ------------------------------------------------------------------ */

    // Reads the real pixel size of the background image
    private loadSheetDimensions(): Promise<void> {
        return new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
                this.sheetOriginalDimensions["sheet1"] = {
                    width: img.naturalWidth,
                    height: img.naturalHeight,
                };
                console.log(`sheet1: ${img.naturalWidth}x${img.naturalHeight}`);
                resolve();
            };
            img.onerror = () => resolve(); // keep the default size if loading fails
            img.src = this.backgroundImageUrl;
        });
    }

    onImageLoad() {
        this.canvas = this.drawingCanvas.nativeElement;
        this.context = this.canvas!.getContext("2d");

        // Trust the displayed image's real size
        const img = this.backgroundImage?.nativeElement as HTMLImageElement | undefined;
        if (img && img.naturalWidth) {
            this.sheetOriginalDimensions[this.currentSheet] = {
                width: img.naturalWidth,
                height: img.naturalHeight,
            };
        }

        if (this.context && this.canvas) {
            // Canvas uses the image's real pixel size; CSS scales it to the screen
            const dims = this.sheetOriginalDimensions[this.currentSheet];
            this.canvas.width = dims.width;
            this.canvas.height = dims.height;

            this.context.strokeStyle = "blue";
            this.context.lineWidth = 2;

            this.drawOnCanvas(); // Redraw the saved sketch
        }
    }

    /* ------------------------------------------------------------------ */
    /* Drawing                                                            */
    /* ------------------------------------------------------------------ */

    // Converts a pointer position on screen into canvas coordinates
    private getCanvasPoint(event: MouseEvent | Touch): { x: number; y: number } {
        const rect = this.canvas!.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) * (this.canvas!.width / rect.width),
            y: (event.clientY - rect.top) * (this.canvas!.height / rect.height),
        };
    }

    onMouseDown(event: MouseEvent | Touch) {
        this.currentTask!.endTimeWatching = new Date();
        this.currentTask!.timeWatching =
            this.currentTask!.endTimeWatching.getTime() - this.currentTask!.startTimeWatching.getTime();
        this.currentTask!.startTimeDrawing = new Date();

        if (this.context && this.canvas) {
            this.drawing = true;
            this.currentLine = [this.getCanvasPoint(event)]; // also records the first point
        }
    }

    onMouseMove(event: MouseEvent | Touch) {
        if (this.drawing && this.canvas) {
            this.currentLine.push(this.getCanvasPoint(event));
            this.drawOnCanvas();
        }
    }

    onMouseUp() {
        if (this.drawing) {
            this.drawing = false;
            this.capturedLines.push(this.currentLine);
            this.sheetDrawings[this.currentSheet] = [...this.capturedLines];
            this.currentLine = [];

            // Save immediately after any drawing change
            this.persistAllDrawings();
        }
    }

    drawOnCanvas() {
        if (this.context) {
            this.context.clearRect(0, 0, this.canvas!.width, this.canvas!.height);
            for (const line of this.capturedLines) {
                if (line.length > 1) {
                    this.context.beginPath();
                    this.context.moveTo(line[0].x, line[0].y);
                    for (let i = 1; i < line.length; i++) {
                        this.context.lineTo(line[i].x, line[i].y);
                    }
                    this.context.stroke();
                }
            }
            // Current line (live)
            if (this.currentLine.length > 1) {
                this.context.beginPath();
                this.context.moveTo(this.currentLine[0].x, this.currentLine[0].y);
                for (let i = 1; i < this.currentLine.length; i++) {
                    this.context.lineTo(this.currentLine[i].x, this.currentLine[i].y);
                }
                this.context.stroke();
            }
        }
    }

    drawLinesOnCanvas(saveContext: CanvasRenderingContext2D) {
        for (const line of this.capturedLines) {
            saveContext.beginPath();
            saveContext.moveTo(line[0].x, line[0].y);
            for (let i = 1; i < line.length; i++) {
                saveContext.lineTo(line[i].x, line[i].y);
            }
            saveContext.strokeStyle = this.context!.strokeStyle as string;
            saveContext.lineWidth = this.context!.lineWidth;
            saveContext.stroke();
        }
    }

    /* ------------------------------------------------------------------ */
    /* Saving: task data                                                  */
    /* ------------------------------------------------------------------ */

    private formatTimestamp(timestamp: number): string {
        const date = new Date(timestamp);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        const hours = String(date.getHours()).padStart(2, "0");
        const minutes = String(date.getMinutes()).padStart(2, "0");
        const seconds = String(date.getSeconds()).padStart(2, "0");
        const milliseconds = String(date.getMilliseconds()).padStart(3, "0");
        // Format: YYYYMMDD_HHMMSS_ms
        return `${year}${month}${day}_${hours}${minutes}${seconds}_${milliseconds}`;
    }

    private createStandardFileName(prefix: string = "Task"): string {
        if (!this.currentTask) return `${prefix}_unknown`;
        const taskNumber = this.currentTask.taskNumber ?? "unknown";
        return `${prefix}_${taskNumber}`;
    }

    // Prefix for every file that belongs to one task, so tasks never overwrite each other
    private taskPrefix(): string {
        return `Task_${this.currentTask?.taskNumber ?? "unknown"}_`;
    }

    saveSkip(fileName: string) {
        this.dataStorageService.saveData(
            `${fileName}.json`,
            new Blob([JSON.stringify({ skipped: true }, null, 2)], { type: "application/json" }),
        );
    }

    saveTask(additionalData: any = null) {
        if (!this.currentTask) return;

        this.currentTask.endTimeDrawing = new Date();
        this.currentTask.timeDrawing =
            this.currentTask.endTimeDrawing.getTime() - this.currentTask.startTimeDrawing.getTime();

        const sheetNumber = parseInt(this.currentSheet.replace("sheet", ""), 10);
        this.currentTask.currentSheet = sheetNumber;

        const fileName = this.createStandardFileName();

        const taskDetails = {
            taskId: this.currentTask.id,
            userId: new Date().toISOString(),
            screenId: `${this.currentTask.taskNumber}_screen_${this.currentTask.id}`,
            currentSheet: this.currentSheet,
            taskData: this.currentTask,
            ...(additionalData || {}),
        };

        const jsonBlob = new Blob([JSON.stringify(taskDetails, null, 2)], { type: "application/json" });
        this.dataStorageService.saveData(`${fileName}.json`, jsonBlob);

        this.saveAllSheetScreenshots(fileName);
    }

    /* ------------------------------------------------------------------ */
    /* Saving: drawings (JSON)                                            */
    /* ------------------------------------------------------------------ */

    // All saved drawing files contain exactly this object
    private getAllDrawings(): { sheet1: Line[] } {
        return { sheet1: this.sheetDrawings["sheet1"] || [] };
    }

    public saveDrawingsOnly(): void {
        try {
            const jsonBlob = new Blob([JSON.stringify(this.getAllDrawings(), null, 2)], {
                type: "application/json",
            });
            this.dataStorageService.saveData(this.taskPrefix() + "All_Sheet_Drawings.json", jsonBlob);
            this.dataStorageService.saveData(`${this.taskPrefix()}All_Sheet_Drawings_${new Date().getTime()}.json`, jsonBlob);
        } catch (error) {
            console.error("Save Drawings Only: Error saving drawings", error);
            try {
                const simpleBlob = new Blob([JSON.stringify(this.getAllDrawings())], {
                    type: "application/json",
                });
                this.dataStorageService.saveData(this.taskPrefix() + "All_Sheet_Drawings_Backup.json", simpleBlob);
            } catch (e) {
                console.error("Save Drawings Only: Failed to save backup", e);
            }
        }
    }

    async saveDrawing(customFileName?: string) {
        const baseFileName = (customFileName || this.createStandardFileName("Drawing")).replace(/\.json$/, "");

        if (this.canvas && this.context) {
            try {
                this.dataStorageService.saveData(
                    this.taskPrefix() + "All_Sheet_Drawings.json",
                    new Blob([JSON.stringify(this.getAllDrawings(), null, 2)], { type: "application/json" }),
                );

                if (customFileName) {
                    await this.saveAllSheetScreenshots(baseFileName);
                }
            } catch (error) {
                console.error("Error saving drawings:", error);
                try {
                    this.dataStorageService.saveData(
                        this.taskPrefix() + "All_Sheet_Drawings_recovery.json",
                        new Blob([JSON.stringify(this.getAllDrawings(), null, 2)], { type: "application/json" }),
                    );
                } catch (recoveryError) {
                    console.error("Could not save recovery drawing data:", recoveryError);
                }
            }
        } else {
            console.error("Canvas or context not available for saving drawings");
        }
    }

    persistAllDrawings(): boolean {
        try {
            const allDrawings = JSON.parse(JSON.stringify(this.getAllDrawings()));

            if (allDrawings.sheet1.length === 0) {
                return false; // nothing to save
            }
            if (JSON.stringify(allDrawings) === JSON.stringify(this.lastSavedDrawings)) {
                return true; // unchanged since last save
            }

            const timestamp = new Date().getTime();
            const saveData = { timestamp: timestamp, sheets: allDrawings };
            const jsonBlob = new Blob([JSON.stringify(saveData, null, 2)], { type: "application/json" });

            this.dataStorageService.saveData(this.taskPrefix() + "All_Sheet_Drawings.json", jsonBlob);

            if (timestamp % 300000 < 10000) {
                // roughly every 5 minutes
                this.dataStorageService.saveData(`${this.taskPrefix()}All_Sheet_Drawings_${timestamp}.json`, jsonBlob);
            }

            this.lastSavedDrawings = allDrawings;
            return true;
        } catch (error) {
            console.error("Error persisting drawings:", error);
            try {
                const emergencyBlob = new Blob([JSON.stringify(this.getAllDrawings())], {
                    type: "application/json",
                });
                this.dataStorageService.saveData(this.taskPrefix() + "Emergency_Drawings_Backup.json", emergencyBlob);
            } catch (e) {
                console.error("Even emergency backup failed:", e);
            }
            return false;
        }
    }

    backupAllDrawings(): void {
        try {
            const allDrawings = this.getAllDrawings();
            if (allDrawings.sheet1.length > 0) {
                const backupBlob = new Blob([JSON.stringify(allDrawings)], { type: "application/json" });
                this.dataStorageService.saveData(this.taskPrefix() + "Auto_Backup_Drawings.json", backupBlob);
            }
        } catch (error) {
            console.error("Auto backup failed:", error);
        }
    }

    forceSaveAllDrawings(): boolean {
        return this.persistAllDrawings();
    }

    /* ------------------------------------------------------------------ */
    /* Saving: screenshots (PNG)                                          */
    /* ------------------------------------------------------------------ */

    async saveAllSheetScreenshots(baseFileName: string) {
        // The last sketch was already saved as Solution_<k>; do not add an empty final screenshot
        if (this.savedSolutions > 0 && (this.sheetDrawings[this.currentSheet] || []).length === 0) {
            return;
        }
        try {
            await this.saveSheetScreenshot("sheet1", baseFileName);
            console.log("Screenshot saved successfully");
        } catch (error) {
            console.error("Error saving screenshot:", error);
        }
    }

    private saveSheetScreenshot(sheetName: string, fileName: string, exactName?: string): Promise<void> {
        const timestamp = new Date().getTime();

        return new Promise<void>((resolve, reject) => {
            this.screenshotQueue.push({ sheetName, fileName, exactName, timestamp, resolve, reject });
            if (!this.screenshotInProgress) {
                this.processScreenshotQueue();
            }
        });
    }

    private finishScreenshotItem() {
        this.screenshotInProgress = false;
        this.processScreenshotQueue();
    }

    private processScreenshotQueue(): void {
        if (this.screenshotInProgress || this.screenshotQueue.length === 0) {
            return;
        }
        this.screenshotInProgress = true;

        const nextItem = this.screenshotQueue.shift();
        if (!nextItem) {
            this.screenshotInProgress = false;
            return;
        }

        const { sheetName, fileName, exactName, timestamp, resolve, reject } = nextItem;

        try {
            if (!this.canvas || !this.context) {
                console.error("Canvas or context not available");
                reject(new Error("Canvas not initialized"));
                this.finishScreenshotItem();
                return;
            }

            const formattedTimestamp = this.formatTimestamp(timestamp);
            const baseFileName: string = fileName.replace(/_sheet\d+$/, "");
            const sheetNumber: string = sheetName.replace("sheet", "");
            // Format: T20240325_142530_123_Task_1_sheet1.png
            const cleanFileName: string = exactName ?? `T${formattedTimestamp}_${baseFileName}_sheet${sheetNumber}.png`;

            const tempCanvas: HTMLCanvasElement = document.createElement("canvas");
            const tempContext: CanvasRenderingContext2D | null = tempCanvas.getContext("2d");
            if (!tempContext) {
                console.error("Could not create temporary canvas context");
                reject(new Error("Temporary canvas context creation failed"));
                this.finishScreenshotItem();
                return;
            }

            const originalDimensions = this.sheetOriginalDimensions[sheetName];

            const image: HTMLImageElement = new Image();
            image.crossOrigin = "anonymous";
            image.src = this.backgroundImageUrl;

            image.onload = () => {
                try {
                    // Output at the image's real pixel size so nothing is stretched
                    tempCanvas.width = image.naturalWidth;
                    tempCanvas.height = image.naturalHeight;
                    tempContext.drawImage(image, 0, 0);

                    // Strokes are stored in the drawing canvas's coordinate space,
                    // so scale them into the image's pixel space
                    const scaleX = image.naturalWidth / originalDimensions.width;
                    const scaleY = image.naturalHeight / originalDimensions.height;

                    tempContext.strokeStyle = "blue";
                    tempContext.lineWidth = 2 * scaleX;

                    const sheetDrawings = this.sheetDrawings[sheetName] || [];
                    for (const line of sheetDrawings) {
                        if (line.length > 1) {
                            tempContext.beginPath();
                            tempContext.moveTo(line[0].x * scaleX, line[0].y * scaleY);
                            for (let i = 1; i < line.length; i++) {
                                tempContext.lineTo(line[i].x * scaleX, line[i].y * scaleY);
                            }
                            tempContext.stroke();
                        }
                    }

                    tempCanvas.toBlob((blob) => {
                        if (blob) {
                            this.dataStorageService.saveData(cleanFileName, blob);
                            console.log(`Screenshot saved: ${cleanFileName}`);
                            resolve();
                        } else {
                            console.error("Failed to create blob for screenshot");
                            reject(new Error("Blob creation failed"));
                        }
                        tempCanvas.remove();
                        this.finishScreenshotItem();
                    }, "image/png");
                } catch (error) {
                    console.error("Error in screenshot generation:", error);
                    reject(error);
                    tempCanvas.remove();
                    this.finishScreenshotItem();
                }
            };

            image.onerror = () => {
                console.error("Failed to load background image:", this.backgroundImageUrl);
                reject(new Error("Image loading failed"));
                tempCanvas.remove();
                this.finishScreenshotItem();
            };
        } catch (error) {
            console.error("Unexpected error in processScreenshotQueue:", error);
            reject(error);
            this.finishScreenshotItem();
        }
    }

    /* ------------------------------------------------------------------ */
    /* Reset                                                              */
    /* ------------------------------------------------------------------ */

    async resetDrawing() {
        const currentDrawings = this.sheetDrawings[this.currentSheet] || [];

        // Only take a screenshot if there is something to reset
        if (currentDrawings.length > 0 && this.currentTask) {
            // Every reset saves the attempt so far as Task_<n>_Try_<k>.png (k = 1, 2, ...).
            // The final answer is still saved as Task_<n>_sheet1.png when the task ends.
            const taskNumber = this.currentTask.taskNumber || "unknown";
            const tryNumber = (this.currentTask.resets || 0) + 1;
            await this.saveSheetScreenshot(
                this.currentSheet,
                `Task_${taskNumber}_Try_${tryNumber}`,
                `Task_${taskNumber}_Try_${tryNumber}.png`,
            );
        }

        if (this.currentTask) {
            this.currentTask.resets = this.currentTask.resets + 1;
            this.currentTask.startTimeWatching = new Date();
        }

        this.capturedLines = [];
        this.sheetDrawings[this.currentSheet] = [];
        this.drawOnCanvas();
    }

    // Number of sketches already saved with "Save and draw another" for this task
    savedSolutions = 0;

    /**
     * "Save this sketch and draw another one" for the same task.
     * Saves the current sketch as Task_<n>_Solution_<k>.png (+ the strokes as .json), then clears the canvas.
     * Unlike reset it does not count as a reset. The sketch left on the canvas at the end of the task is
     * still saved as the normal Task_<n>_sheet1.png.
     */
    async saveAndDrawAnother() {
        const drawings = this.sheetDrawings[this.currentSheet] || [];
        if (drawings.length === 0 || !this.currentTask) {
            return; // nothing drawn yet
        }

        this.savedSolutions++;
        const name = `Task_${this.currentTask.taskNumber || "unknown"}_Solution_${this.savedSolutions}`;

        await this.saveSheetScreenshot(this.currentSheet, name, `${name}.png`);

        const jsonBlob = new Blob([JSON.stringify({ timestamp: new Date().getTime(), sheets: { sheet1: drawings } }, null, 2)], {
            type: "application/json",
        });
        this.dataStorageService.saveData(`${name}.json`, jsonBlob);

        this.capturedLines = [];
        this.sheetDrawings[this.currentSheet] = [];
        this.drawOnCanvas();
    }

    // With only one image, resetting "all sheets" is the same as resetting the current one.
    // Kept so the toolbar button (if it still exists) keeps working.
    async resetAllDrawings() {
        await this.resetDrawing();
    }

    /* ------------------------------------------------------------------ */
    /* Tablet (touch) handlers                                            */
    /* ------------------------------------------------------------------ */

    onTouchStart(event: TouchEvent) {
        event.preventDefault(); // prevents page scrolling on touch
        this.onMouseDown(event.touches[0]);
    }

    onTouchMove(event: TouchEvent) {
        event.preventDefault();
        this.onMouseMove(event.touches[0]);
    }

    onTouchEnd(event: TouchEvent) {
        event.preventDefault();
        this.onMouseUp();
    }
}