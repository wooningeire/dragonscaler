<script lang="ts">
import { Draggable } from "@vaie/hui";
import {
    onDestroy,
    untrack,
} from "svelte";
import { quadInOut } from "svelte/easing";
import { Tween } from "svelte/motion";
import { vec3d } from "wgpu-matrix";
import { store } from "../Store.svelte";
import type { Character } from "../character/Character.svelte";
import CharacterCanvas from "./CharacterCanvas.svelte";
import { buildCharacterRenderFrame } from "./characterRenderModel";

type FocusedCharacterGeometry = {
    character: Character,
    scaleFac: number,
    shoulderY: number | null,
};

const CAMERA_EASE_OPTIONS = {
    duration: 500,
    easing: quadInOut,
};

let viewport: HTMLElement;
const {camera, cameraOrbit} = store;
let focusedCharacterGeometry: FocusedCharacterGeometry | null = null;
let focusedProjectionCharacter: Character | null = $state(null);
let focusedProjectionTimeout: number | null = null;
const focusedProjectedHeightTween = new Tween(0, {duration: 0});
const focusedProjectedHeight = $derived(2 ** focusedProjectedHeightTween.current);
const displayCharacters = $derived(store.characterManager.displayCharacters);

const projectionOverride = $derived.by(() => {
    if (focusedProjectionCharacter === null) return null;

    const [centerXMeters, centerProjectedYMeters] = camera.screenToWorld(
        camera.viewportDimsPx.width * 0.5 + store.focusOffsetPx.x,
        camera.viewportDimsPx.height * 0.5 + store.focusOffsetPx.y,
    );
    return {
        character: focusedProjectionCharacter,
        projectedHeightMeters: focusedProjectedHeight,
        centerXMeters,
        centerProjectedYMeters,
    };
});

const clearFocusedProjectionTimeout = () => {
    if (focusedProjectionTimeout === null) return;

    clearTimeout(focusedProjectionTimeout);
    focusedProjectionTimeout = null;
};

const finishFocusedProjectionAfterEase = (character: Character) => {
    clearFocusedProjectionTimeout();

    focusedProjectionTimeout = setTimeout(
        () => {
            if (focusedProjectionCharacter === character) {
                focusedProjectionCharacter = null;
            }

            focusedProjectionTimeout = null;
        },
        CAMERA_EASE_OPTIONS.duration,
    );
};

onDestroy(clearFocusedProjectionTimeout);

const renderFrame = $derived(buildCharacterRenderFrame({
    characters: displayCharacters,
    positionsX: store.characterManager.positionsX,
    camera,
    editingCharacter: store.characterManager.editingCharacter,
    selectedCharacter: store.characterManager.selectedCharacter,
    projectionOverride,
    gridlinesOnTop: store.gridlinesOnTop,
}));

const focusSelectedCharacter = (selected: Character) => {
    const index = displayCharacters.indexOf(selected);
    if (index === -1) return;

    const {x, y, scalePxPerMeter} = store.centeredCameraPosition(index);
    const radius = cameraOrbit.radius * (camera.scalePxPerMeter / scalePxPerMeter);
    cameraOrbit.moveTo([x, y, 0], radius, CAMERA_EASE_OPTIONS);
};

let canvas = $state<HTMLCanvasElement>()!;

$effect(() => {
    const selected = store.characterManager.selectedCharacter;
    if (selected === null) {
        focusedCharacterGeometry = null;
        focusedProjectionCharacter = null;
        clearFocusedProjectionTimeout();
        return;
    }

    const scaleFac = selected.scaleFac;
    const shoulderY = selected.validShoulderY;
    const selectedChanged = focusedCharacterGeometry?.character !== selected;
    const scaleChanged = (
        !selectedChanged
        && !Object.is(
            focusedCharacterGeometry?.scaleFac,
            scaleFac,
        )
    );
    const shoulderChanged = (
        !selectedChanged
        && !Object.is(
            focusedCharacterGeometry?.shoulderY,
            shoulderY,
        )
    );
    const projectionChanged = scaleChanged || shoulderChanged;
    focusedCharacterGeometry = {
        character: selected,
        scaleFac,
        shoulderY,
    };

    if (!selectedChanged && !projectionChanged) return;

    untrack(() => {
        if (projectionChanged) {
            focusedProjectionCharacter = selected;
            finishFocusedProjectionAfterEase(selected);
        } else {
            focusedProjectionCharacter = null;
            clearFocusedProjectionTimeout();
        }

        focusedProjectedHeightTween.set(
            Math.log2(scaleFac),
            projectionChanged ? CAMERA_EASE_OPTIONS : {duration: 0},
        );
        focusSelectedCharacter(selected);
    });
});
</script>

<Draggable
    onDown={({ button }) => {
        if (button !== 1) return;

        canvas?.requestPointerLock();
    }}

    onDrag={({ button, movement, pointerEvent }) => {
        if (button !== 1) return;

        cameraOrbit.pan(camera.screenOffsetToWorld(movement.x, movement.y));
        pointerEvent.preventDefault();
    }}

    onUp={() => {
        document.exitPointerLock();
    }}
>
    {#snippet dragTarget({ onpointerdown })}
        <character-viewport
            bind:this={viewport}
            bind:clientWidth={camera.viewportDimsPx.width}
            bind:clientHeight={camera.viewportDimsPx.height}
            {onpointerdown}
            onwheel={(event: WheelEvent) => {
                const {left, top} = viewport.getBoundingClientRect();
                const {width, height} = camera.viewportDimsPx;
                const factor = 2 ** (-event.deltaY * 0.001);
                const offset = camera.screenOffsetToWorld(
                    event.clientX - left - width * 0.5,
                    event.clientY - top - height * 0.5,
                );
                cameraOrbit.moveTo(
                    vec3d.addScaled(cameraOrbit.offset, offset, 1 - 1 / factor),
                    cameraOrbit.radius / factor,
                );
            }}
            role="application"
        >
            <CharacterCanvas
                frame={renderFrame}
                bind:canvas
            />
        </character-viewport>
    {/snippet}
</Draggable>

<style lang="scss">
character-viewport {
    grid-area: 1/1;

    position: relative;
    overflow: hidden;

    display: grid;
    place-items: stretch;
    touch-action: none;

    > :global(*) {
        grid-area: 1/1;
    }
}
</style>
