<script lang="ts">
import { Draggable } from "@vaie/hui";
import {
    onDestroy,
    untrack,
} from "svelte";
import { Tween } from "svelte/motion";
import {
    centeredCameraPositionForCharacter,
    store,
} from "#lib/types/Store.svelte";
import {
    CAMERA_EASE_DURATION_MS,
    CAMERA_EASE_OPTIONS,
    cameraScaleFromTweenValue,
    cameraScaleToTweenValue,
} from "#lib/types/Camera2d.svelte";
import type { Character } from "#lib/types/Character.svelte";
import CharacterCanvas from "./CharacterCanvas.svelte";
import { buildCharacterRenderFrame } from "./characterRenderModel";
import {
    characterProjectionMetrics,
    projectViewportYMeters,
    unprojectViewportYMeters,
} from "#lib/util/viewportProjection";

type FocusedCharacterGeometry = {
    character: Character,
    scaleFac: number,
    shoulderY: number | null,
};

const MIDDLE_BUTTON_MASK = 4;

let viewport: HTMLDivElement;
let viewportWidth = $state(0);
let viewportHeight = $state(0);
let viewportLeft = $state(0);
let viewportTop = $state(0);
let focusedCharacterGeometry: FocusedCharacterGeometry | null = null;
let focusedProjectionCharacter: Character | null = $state(null);
let focusedProjectionTimeout: number | null = null;
const focusedProjectedHeightTween = new Tween(cameraScaleToTweenValue(1), {duration: 0});
const focusedProjectedHeight = $derived(cameraScaleFromTweenValue(focusedProjectedHeightTween.current));
const displayCharacters = $derived(store.characterManager.displayCharacters);

const logPerspective = $derived(store.characterManager.logPerspective);
const focusOffsetPx = $derived({
    x: (store.camera.viewportInsetsPx.left - store.camera.viewportInsetsPx.right) * 0.5,
    y: (store.camera.viewportInsetsPx.top - store.camera.viewportInsetsPx.bottom) * 0.5,
});
const projectionOverride = $derived.by(() => {
    if (focusedProjectionCharacter === null) return null;

    return {
        character: focusedProjectionCharacter,
        projectedHeightMeters: focusedProjectedHeight,
        centerXMeters: store.camera.posMetersX + focusOffsetPx.x / store.camera.scalePxPerMeter,
        centerProjectedYMeters: projectViewportYMeters(
            store.camera.posMetersY,
            logPerspective,
        ) - focusOffsetPx.y / store.camera.scalePxPerMeter,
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
        CAMERA_EASE_DURATION_MS,
    );
};

onDestroy(clearFocusedProjectionTimeout);

$effect(() => {
    viewportWidth;
    viewportHeight;

    if (viewport === undefined) return;

    const rect = viewport.getBoundingClientRect();
    viewportLeft = rect.left;
    viewportTop = rect.top;
    store.camera.viewportDimsPx.width = rect.width;
    store.camera.viewportDimsPx.height = rect.height;
    store.camera.viewportPositionPx.x = rect.left + rect.width / 2;
    store.camera.viewportPositionPx.y = rect.top + rect.height / 2;
});

const renderFrame = $derived(buildCharacterRenderFrame({
    characters: displayCharacters,
    positionsX: store.characterManager.positionsX,
    camera: {
        posMetersX: store.camera.posMetersX,
        posMetersY: store.camera.posMetersY,
        scalePxPerMeter: store.camera.scalePxPerMeter,
        viewportPositionPx: {
            x: store.camera.viewportPositionPx.x - viewportLeft,
            y: store.camera.viewportPositionPx.y - viewportTop,
        },
    },
    widthPx: viewportWidth,
    heightPx: viewportHeight,
    editingCharacter: store.characterManager.editingCharacter,
    selectedCharacter: store.characterManager.selectedCharacter,
    projectionOverride,
    logPerspective,
    gridlinesOnTop: store.gridlinesOnTop,
}));

const focusSelectedCharacter = (selected: Character) => {
    const index = displayCharacters.indexOf(selected);
    if (index === -1) return;

    const positionX = store.characterManager.positionsX[index];
    const viewportDimsPx = {
        width: store.camera.viewportDimsPx.width,
        height: store.camera.viewportDimsPx.height,
    };
    const viewportInsetsPx = {
        top: store.camera.viewportInsetsPx.top,
        right: store.camera.viewportInsetsPx.right,
        bottom: store.camera.viewportInsetsPx.bottom,
        left: store.camera.viewportInsetsPx.left,
    };
    const pos = centeredCameraPositionForCharacter({
        character: selected,
        positionX,
        viewportDimsPx,
        viewportInsetsPx,
        logPerspective,
    });

    store.camera.setPosMetersXWithEase(pos.x);
    store.camera.setPosMetersYWithEase(pos.y);
    store.camera.setScalePxPerMeterWithEase(pos.scalePxPerMeter);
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

        const projectedHeightMeters = characterProjectionMetrics(
            selected,
            logPerspective,
        ).height;

        focusedProjectedHeightTween.set(
            cameraScaleToTweenValue(projectedHeightMeters),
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

        const camera = store.camera;
        camera.setPosMetersX(camera.posMetersX - movement.x / camera.scalePxPerMeter);
        camera.setPosMetersY(unprojectViewportYMeters(
            projectViewportYMeters(
                camera.posMetersY,
                logPerspective,
            ) + movement.y / camera.scalePxPerMeter,
            logPerspective,
        ));

        pointerEvent.preventDefault();
    }}

    onUp={() => {
        document.exitPointerLock();
    }}
>
    {#snippet dragTarget({ onpointerdown })}
        <character-viewport
            bind:this={viewport}
            bind:clientWidth={viewportWidth}
            bind:clientHeight={viewportHeight}
            {onpointerdown}
            onwheel={(event: WheelEvent) => {
                const camera = store.camera;
                const mouseX = event.clientX - camera.viewportPositionPx.x;
                const mouseY = event.clientY - camera.viewportPositionPx.y;

                const worldX = camera.posMetersX + mouseX / camera.scalePxPerMeter;
                const projectedWorldY = projectViewportYMeters(
                    camera.posMetersY,
                    logPerspective,
                ) - mouseY / camera.scalePxPerMeter;

                const scaleFac = 2 ** (-event.deltaY * 0.001);
                camera.setScalePxPerMeter(camera.scalePxPerMeter * scaleFac);
                camera.setPosMetersX(worldX - mouseX / camera.scalePxPerMeter);
                camera.setPosMetersY(unprojectViewportYMeters(
                    projectedWorldY + mouseY / camera.scalePxPerMeter,
                    logPerspective,
                ));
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
