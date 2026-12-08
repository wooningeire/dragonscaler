import { quadInOut } from "svelte/easing";
import type { Character } from "./character/Character.svelte";
import { CharacterManager } from "./character/CharacterManager.svelte";
import { DatabaseStore } from "./pb/DatabaseStore.svelte";
import { Camera } from "./viewport/Camera.svelte";
import { CameraOrbit } from "./viewport/CameraOrbit.svelte";


const FOCUS_PADDING_FAC = 1.5;

export class Store {
    readonly characterManager = new CharacterManager();
    readonly databaseStore = new DatabaseStore();
    private readonly viewportDimsPx = $state({width: 0, height: 0});
    readonly viewportInsetsPx = $state({
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    });
    readonly focusOffsetPx = $derived({
        x: (this.viewportInsetsPx.left - this.viewportInsetsPx.right) * 0.5,
        y: (this.viewportInsetsPx.top - this.viewportInsetsPx.bottom) * 0.5,
    });

    readonly cameraOrbit = new CameraOrbit();
    readonly camera = new Camera(this.cameraOrbit, this.viewportDimsPx);

    accentSilhouetteFac = $state(0);

    async loadCharacters() {
        this.characterManager.characters = await this.databaseStore.loadCharacterData();
    }

    async beginNewCharacter() {
        this.characterManager.beginNewCharacter(await this.databaseStore.createOwnerIdentityObject());
    }

    centeredCameraPosition(character: Character) {
        const modelMat = character.modelMat;
        if (modelMat === null) return null;

        const width = Math.abs(modelMat[0]) + Math.abs(modelMat[4]);
        const height = Math.abs(modelMat[1]) + Math.abs(modelMat[5]);
        const {top, right, bottom, left} = this.viewportInsetsPx;
        const focusWidthPx = Math.max(1, this.viewportDimsPx.width - left - right);
        const focusHeightPx = Math.max(1, this.viewportDimsPx.height - top - bottom);
        const scalePxPerMeter = Math.min(
            focusHeightPx / (Math.max(0.001, height) * FOCUS_PADDING_FAC),
            focusWidthPx / (Math.max(0.001, width) * FOCUS_PADDING_FAC),
        );
        const [offsetX, offsetY] = this.camera.screenOffsetToWorld(
            this.focusOffsetPx.x,
            this.focusOffsetPx.y,
            scalePxPerMeter,
        );

        return {
            x: modelMat[12] + (modelMat[0] + modelMat[4]) * 0.5 - offsetX,
            y: modelMat[13] + (modelMat[1] + modelMat[5]) * 0.5 - offsetY,
            scalePxPerMeter,
        };
    }

    focusCharacter(character: Character) {
        const position = this.centeredCameraPosition(character);
        if (position === null) return;

        const {x, y, scalePxPerMeter} = position;
        const radius = this.cameraOrbit.radius * (this.camera.scalePxPerMeter / scalePxPerMeter);
        this.cameraOrbit.moveTo(new Float32Array([x, y, 0]), radius, {
            duration: 500,
            easing: quadInOut,
        });
    }
}

export const store = new Store();
