import type { Character } from "#lib/character/Character.svelte.ts";
import { GpuCharacterBindings } from "./GpuCharacterBindings.svelte";

const DEFAULT_ACCENT_COLOR = 0xe6e6e6;
const PLACEHOLDER_ALPHA = 63;


export class GpuCharacterTexturesManager {
    private readonly device: GPUDevice;

    private readonly placeholderTextures = new Map<number, GPUTexture>();
    private readonly sampler: GPUSampler;
    readonly textureBindGroupLayout: GPUBindGroupLayout;

    private readonly characterBindings = new WeakMap<Character, {
        bindings: GpuCharacterBindings,
        isLoadingFile: boolean,
    }>();


    constructor({
        device,
    }: {
        device: GPUDevice,
    }) {
        this.device = device;

        this.sampler = device.createSampler({
            magFilter: "nearest",
            minFilter: "linear",
        });
        
        this.textureBindGroupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.FRAGMENT,
                    sampler: {
                        type: "filtering",
                    },
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {
                        sampleType: "float",
                    },
                },
                {
                    binding: 2,
                    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                    buffer: {
                        type: "uniform",
                    },
                },
            ],
        });
    }


    private createPlaceholderTexture(color: number) {
        const existingTexture = this.placeholderTextures.get(color);
        if (existingTexture !== undefined) return existingTexture;

        const texture = this.device.createTexture({
            size: [1, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        this.device.queue.writeTexture(
            {texture},
            new Uint8Array([
                (color >> 16) & 0xff,
                (color >> 8) & 0xff,
                color & 0xff,
                PLACEHOLDER_ALPHA,
            ]),
            {bytesPerRow: 4},
            [1, 1],
        );
        this.placeholderTextures.set(color, texture);
        return texture;
    }


    getOrCreateCharacterTextureBindings(character: Character) {
        const existingBindings = this.characterBindings.get(character);
        if (existingBindings !== undefined) {
            if (!existingBindings.isLoadingFile && character.image !== null) {
                existingBindings.bindings.setTextureToFile(character.image.file);
                existingBindings.isLoadingFile = true;
            }
            
            return existingBindings.bindings;
        }



        const uniformsBuffer = this.device.createBuffer({
            label: "character uniforms buffer",
            size: 64 + 12 + 4,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
        });
        const accentColor = character.imageAccentColor ?? DEFAULT_ACCENT_COLOR;
        this.device.queue.writeBuffer(uniformsBuffer, 64, new Float32Array([
            ((accentColor >> 16) & 0xff) / 255,
            ((accentColor >> 8) & 0xff) / 255,
            (accentColor & 0xff) / 255,
        ]));

        const bindings = new GpuCharacterBindings({
            device: this.device,
            texture: this.createPlaceholderTexture(accentColor),
            uniformsBuffer,
            sampler: this.sampler,
            bindGroupLayout: this.textureBindGroupLayout,
            character,
        });
        

        let isLoadingFile = false;
        if (character.image !== null) {
            isLoadingFile = true;

            bindings.setTextureToFile(character.image.file);
        }

        this.characterBindings.set(character, {
            bindings,
            isLoadingFile,
        });
        return bindings;
    }


    destroy() {
        for (const texture of this.placeholderTextures.values()) {
            texture.destroy();
        }
        this.placeholderTextures.clear();
    }
}
