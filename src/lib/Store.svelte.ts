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

    readonly cameraOrbit = new CameraOrbit(() => this.viewportDimsPx.height);
    readonly camera = new Camera(this.cameraOrbit, this.viewportDimsPx);

    gridlinesOnTop = $state(true);
    
    async loadCharacters() {
        this.characterManager.characters = await this.databaseStore.loadCharacterData();
    }

    async beginNewCharacter() {
        this.characterManager.beginNewCharacter(await this.databaseStore.createOwnerIdentityObject());
    }

    centeredCameraPosition(index: number) {
        const character = this.characterManager.displayCharacters[index];
        const {viewportWidth: width, scaleFac: height} = character;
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
            x: this.characterManager.positionsX[index] + width * 0.5 - offsetX,
            y: (0.5 - character.anchor.y) * height - offsetY,
            scalePxPerMeter,
        };
    }
}

export const store = new Store();
