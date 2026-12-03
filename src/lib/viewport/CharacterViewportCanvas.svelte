<script lang="ts">
import type { Character } from "../character/Character.svelte";
import type { Camera } from "./Camera.svelte";
import { GpuViewportManager } from "./GpuViewportManager";

let {
    camera,
    characters,
    positionsX,
    editingCharacter,
    canvas = $bindable(),
    manager = $bindable(),
}: {
    camera: Camera,
    characters: Character[],
    positionsX: number[],
    editingCharacter: Character | null,
    canvas: HTMLCanvasElement,
    manager: GpuViewportManager,
} = $props();

GpuViewportManager.mount({
    getCanvas: () => canvas,
})
    .then(result => manager = result);

$effect(() => {
    manager?.draw(
        camera,
        characters,
        positionsX,
        editingCharacter,
    );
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
