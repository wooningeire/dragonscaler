<script lang="ts">
import type { CharacterRenderFrame } from "./characterRenderModel";
import {
    GpuViewportManager,
} from "./GpuViewportManager";

let {
    frame,
    canvas = $bindable(),
}: {
    frame: CharacterRenderFrame,
    canvas: HTMLCanvasElement,
} = $props();

let manager: GpuViewportManager | null = $state(null);

GpuViewportManager.mount({
    getCanvas: () => canvas,
})
    .then(result => manager = result);

$effect(() => {
    manager?.draw(frame);
});
</script>

<canvas bind:this={canvas}></canvas>

<style lang="scss">
canvas {
    width: 100%;
    height: 100%;

    pointer-events: none;
}
</style>
