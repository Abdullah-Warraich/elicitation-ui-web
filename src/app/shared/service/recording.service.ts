import { EventEmitter, Injectable } from "@angular/core";
import { domToCanvas } from "modern-screenshot";
import { DataStorageService } from "./data.storage.service";
import { MessageService } from "./message.service";

@Injectable({
    providedIn: "root",
})
export class RecordingService {
    private mediaRecorder: MediaRecorder | null = null;
    private screenStream: MediaStream | null = null;
    private audioStream: MediaStream | null = null;
    private canvasRenderTimer: any = null;
    private notSupported: boolean = false;
    private suppressStopEmit: boolean = false;
    private chunks: BlobPart[] = [];

    private recordingStopped = new EventEmitter<void>();

    constructor(
        private dataStorageService: DataStorageService,
        private messageService: MessageService,
    ) {}

    isRecording(): boolean {
        return this.mediaRecorder?.state === "recording";
    }

    canRecordScreen(): boolean {
        return !!(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function");
    }

    async startRecording(): Promise<boolean> {
        if (this.isRecording()) {
            return true;
        }
        this.notSupported = false;
        this.suppressStopEmit = false;
        this.chunks = [];

        try {
            // 1. Request Microphone FIRST on a user tap so mobile browsers always show the permission prompt
            this.audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            console.log("[Recording] Microphone stream acquired");

            // 2. Get Video Stream (native tab share on desktop, DOM canvas on tablet)
            if (this.canRecordScreen()) {
                try {
                    this.screenStream = await navigator.mediaDevices.getDisplayMedia({
                        video: true,
                        preferCurrentTab: true,
                    } as any);

                    const surface = (this.screenStream.getVideoTracks()[0].getSettings() as any).displaySurface;
                    if (surface && surface !== "browser") {
                        this.releaseStreams();
                        alert(
                            'Please choose "This tab" in the sharing dialog and try again.\n' +
                                'Bitte wählen Sie im Freigabe-Dialog "Dieser Tab" und versuchen Sie es erneut.',
                        );
                        return false;
                    }
                } catch (err) {
                    if ((err as any)?.name === "NotSupportedError") {
                        this.screenStream = await this.createDomCanvasStream(5);
                    } else {
                        throw err;
                    }
                }
            } else {
                console.log("[Recording] Using tablet DOM-to-Canvas fallback");
                this.screenStream = await this.createDomCanvasStream(5);
            }

            const tracks = [...this.screenStream.getVideoTracks(), ...this.audioStream.getAudioTracks()];
            const combinedStream = new MediaStream(tracks);

            const mimeType = this.pickMimeType();
            console.log("[Recording] Starting MediaRecorder with mimeType:", mimeType || "browser-default");

            // Inside startRecording(), replace the MediaRecorder creation lines with:
            const recorder = new MediaRecorder(combinedStream, {
                ...(mimeType ? { mimeType } : {}),
                videoBitsPerSecond: 2_500_000,
            });
            this.mediaRecorder = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    this.chunks.push(event.data);
                }
            };

            this.screenStream.getVideoTracks()[0].onended = () => {
                console.warn("[Recording] Screen track ended by user.");
                if (this.isRecording()) {
                    this.stopRecording();
                }
            };

            recorder.start(1000);
            console.log("[Recording] Started successfully");
            return true;
        } catch (error) {
            console.error("[Recording] Failed to start:", error);
            this.releaseStreams();
            this.mediaRecorder = null;
            this.notSupported = true;
            this.messageService.recordingNotSupported();
            return false;
        }
    }

    /** Stops recording, waits for final data chunk, saves the file, and ONLY THEN resolves */
    async stopRecording(): Promise<void> {
        const recorder = this.mediaRecorder;
        if (!recorder || recorder.state === "inactive") {
            console.warn("[Recording] stopRecording called, but recorder is not active.");
            this.mediaRecorder = null;
            this.releaseStreams();
            return;
        }

        return new Promise<void>((resolve) => {
            recorder.onstop = () => {
                const shouldSuppress = this.suppressStopEmit;
                this.suppressStopEmit = false;
                this.mediaRecorder = null;

                console.log(`[Recording] Stopped. Chunks collected: ${this.chunks.length}`);

                if (!shouldSuppress && this.chunks.length > 0) {
                    const mime = recorder.mimeType || "video/webm";
                    const ext = mime.includes("mp4") ? "mp4" : "webm";
                    const blob = new Blob(this.chunks, { type: mime });
                    const fileName = `${this.dataStorageService.participantId}_recording.${ext}`;
                    this.dataStorageService.saveData(fileName, blob);
                } else {
                    console.warn("[Recording] No video chunks saved (suppressed or empty).");
                }

                this.chunks = [];
                this.releaseStreams();

                if (!shouldSuppress) {
                    this.recordingStopped.emit();
                }
                resolve();
            };

            try {
                recorder.requestData(); // Force flush buffered audio/video before stopping
            } catch (_) {}
            recorder.stop();
        });
    }

    cancelRecording(): void {
        this.suppressStopEmit = true;
        if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
            this.mediaRecorder.stop();
        } else {
            this.suppressStopEmit = false;
            this.chunks = [];
            this.mediaRecorder = null;
            this.releaseStreams();
        }
    }

    private domSnapshotTimer: any = null;
    private pointerCleanup: (() => void) | null = null;

    private async createDomCanvasStream(fps: number = 24): Promise<MediaStream> {
        const scale = 0.85; // Near-native sharpness with ~28% fewer pixels for faster encoding
        const outputCanvas = document.createElement("canvas");
        outputCanvas.width = Math.round(window.innerWidth * scale);
        outputCanvas.height = Math.round(window.innerHeight * scale);
        const ctx = outputCanvas.getContext("2d", { alpha: false })!;

        // Offscreen buffer holding the latest static UI snapshot
        const uiBuffer = document.createElement("canvas");
        uiBuffer.width = outputCanvas.width;
        uiBuffer.height = outputCanvas.height;
        const uiCtx = uiBuffer.getContext("2d")!;

        let isSnapshotting = false;
        let pixelToggle = 0;
        let pointerPos: { x: number; y: number; active: boolean } | null = null;

        // Track finger/stylus position so quick taps & gestures always appear in the video
        const onPointerDown = (e: PointerEvent) => {
            pointerPos = { x: e.clientX, y: e.clientY, active: true };
        };
        const onPointerMove = (e: PointerEvent) => {
            pointerPos = { x: e.clientX, y: e.clientY, active: e.buttons > 0 || e.pressure > 0 };
        };
        const onPointerUp = () => {
            if (pointerPos) pointerPos.active = false;
        };

        window.addEventListener("pointerdown", onPointerDown, { passive: true });
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        window.addEventListener("pointerup", onPointerUp, { passive: true });
        this.pointerCleanup = () => {
            window.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onPointerUp);
        };

        // 1. Slow DOM snapshot (every 500ms) -> zero touch/pen lag
        const captureDomBackground = async () => {
            if (isSnapshotting) return;
            isSnapshotting = true;
            try {
                const targetW = Math.round(window.innerWidth * scale);
                const targetH = Math.round(window.innerHeight * scale);
                if (uiBuffer.width !== targetW || uiBuffer.height !== targetH) {
                    uiBuffer.width = targetW;
                    uiBuffer.height = targetH;
                }

                const snapshot = await domToCanvas(document.body, {
                    width: window.innerWidth,
                    height: window.innerHeight,
                    scale,
                    // Skip re-cloning heavy <canvas> elements here since we draw them live below
                    filter: (node) => node.nodeName !== "CANVAS",
                });

                uiCtx.fillStyle = "#ffffff";
                uiCtx.fillRect(0, 0, uiBuffer.width, uiBuffer.height);
                uiCtx.drawImage(snapshot, 0, 0, uiBuffer.width, uiBuffer.height);
            } catch (e) {
                console.warn("[Recording] DOM snapshot skipped:", e);
            } finally {
                isSnapshotting = false;
            }
        };

        await captureDomBackground();
        this.domSnapshotTimer = setInterval(captureDomBackground, 500);

        // 2. Fast compositor (24 FPS) -> copies cached UI + live drawing canvases + stylus dot (<1ms)
        const compositeFrame = () => {
            if (outputCanvas.width !== uiBuffer.width || outputCanvas.height !== uiBuffer.height) {
                outputCanvas.width = uiBuffer.width;
                outputCanvas.height = uiBuffer.height;
            }

            // Draw cached UI background
            ctx.drawImage(uiBuffer, 0, 0);

            // Overlay any live on-screen <canvas> elements (your sketch pad) at their exact screen position
            const liveCanvases = document.querySelectorAll("canvas");
            liveCanvases.forEach((canvasEl) => {
                if (canvasEl === outputCanvas || canvasEl === uiBuffer || canvasEl.width === 0 || canvasEl.height === 0) {
                    return;
                }
                const rect = canvasEl.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                    ctx.drawImage(
                        canvasEl,
                        rect.left * scale,
                        rect.top * scale,
                        rect.width * scale,
                        rect.height * scale,
                    );
                }
            });

            // Draw visible stylus/finger indicator so fast taps never go missing
            if (pointerPos) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(pointerPos.x * scale, pointerPos.y * scale, pointerPos.active ? 10 * scale : 6 * scale, 0, Math.PI * 2);
                ctx.fillStyle = pointerPos.active ? "rgba(255, 59, 48, 0.55)" : "rgba(0, 122, 255, 0.35)";
                ctx.fill();
                ctx.restore();
            }

            // 1px heartbeat so mobile MediaRecorder never drops frames
            pixelToggle = (pixelToggle + 1) % 2;
            ctx.fillStyle = pixelToggle === 0 ? "#fefefe" : "#ffffff";
            ctx.fillRect(0, 0, 1, 1);
        };

        compositeFrame();
        this.canvasRenderTimer = setInterval(compositeFrame, 1000 / fps);

        return outputCanvas.captureStream(fps);
    }

    private pickMimeType(): string | undefined {
        return [
            "video/webm;codecs=vp8,opus",
            "video/webm;codecs=vp9,opus",
            "video/webm",
            "video/mp4",
        ].find((type) => MediaRecorder.isTypeSupported(type));
    }

    private releaseStreams() {
        if (this.canvasRenderTimer) {
            clearInterval(this.canvasRenderTimer);
            this.canvasRenderTimer = null;
        }
        if (this.domSnapshotTimer) {
            clearInterval(this.domSnapshotTimer);
            this.domSnapshotTimer = null;
        }
        if (this.pointerCleanup) {
            this.pointerCleanup();
            this.pointerCleanup = null;
        }
        this.stopMediaTracks(this.screenStream);
        this.stopMediaTracks(this.audioStream);
        this.screenStream = null;
        this.audioStream = null;
    }

    private stopMediaTracks(stream: MediaStream | null) {
        if (stream) {
            stream.getTracks().forEach((track) => track.stop());
        }
    }

    takeScreenshot(fileName: string, stream: MediaStream | null): Promise<void> {
        return new Promise((resolve, reject) => {
            const videoTrack = stream?.getVideoTracks()[0];
            if (!stream || !videoTrack) {
                resolve();
                return;
            }

            const captureCanvas = document.createElement("canvas");
            const context = captureCanvas.getContext("2d");
            const video = document.createElement("video");

            video.srcObject = new MediaStream([videoTrack]);
            video.onloadedmetadata = () => {
                captureCanvas.width = video.videoWidth;
                captureCanvas.height = video.videoHeight;
                video
                    .play()
                    .then(() => {
                        context?.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
                        captureCanvas.toBlob((blob) => {
                            if (blob) {
                                this.dataStorageService.saveData(fileName, blob);
                                resolve();
                            } else {
                                reject(new Error("Screenshot Blob konnte nicht erstellt werden."));
                            }
                        }, "image/png");
                        video.pause();
                        video.srcObject = null;
                    })
                    .catch((error) => {
                        console.error("Error playing video for screenshot", error);
                        reject(error);
                    });
            };
        });
    }

    public getScreenStream(): MediaStream | null {
        return this.screenStream;
    }

    public recordingNotSupported(): boolean {
        return this.notSupported;
    }

    public getRecordingStoppedEvent(): EventEmitter<void> {
        return this.recordingStopped;
    }
}