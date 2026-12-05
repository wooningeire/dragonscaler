<script lang="ts">
import { Draggable } from "@vaie/hui";
import { untrack } from "svelte";
import { quadInOut } from "svelte/easing";
import { vec3 } from "wgpu-matrix";
import { store } from "../Store.svelte";
    import { GpuViewportManager } from "./GpuViewportManager";

let viewport: HTMLElement;
let canvas = $state<HTMLCanvasElement>()!;
const {camera, cameraOrbit} = store;
const displayCharacters = $derived(store.characterManager.displayCharacters);

$effect(() => {
    const selected = store.characterManager.selectedCharacter;
    if (selected === null) return;

    untrack(() => {
        const index = displayCharacters.indexOf(selected);
        if (index === -1) return;

        const {x, y, scalePxPerMeter} = store.centeredCameraPosition(index);
        const radius = cameraOrbit.radius * (camera.scalePxPerMeter / scalePxPerMeter);
        cameraOrbit.moveTo(new Float32Array([x, y, 0]), radius, {
            duration: 500,
            easing: quadInOut,
        });
    });
});

let manager = $state<GpuViewportManager>()!;
$effect(() => {
    manager?.resize({camera});
});


GpuViewportManager.mount({
    getCanvas: () => canvas,
})
    .then(result => manager = result);

$effect(() => {
    const selected = store.characterManager.selectedCharacter;
    const index = selected === null ? 0 : Math.max(0, displayCharacters.indexOf(selected));
    manager?.draw({
        camera,
        character: displayCharacters[index],
        positionX: store.characterManager.positionsX[index],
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
                    vec3.addScaled(cameraOrbit.offset, offset, 1 - 1 / factor),
                    cameraOrbit.radius / factor,
                );
            }}
            role="application"
        >
            <canvas bind:this={canvas}></canvas>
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

canvas {
    width: 100%;
    height: 100%;

    pointer-events: none;
}
</style>
