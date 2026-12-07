import type { Character } from "#lib/character/Character.svelte.ts";
import { GpuCharacterBindings } from "./GpuCharacterBindings.svelte";

export class GpuCharacterTexturesManager {
    private readonly device: GPUDevice;

    private readonly placeholderTexture: GPUTexture;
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
        
        const placeholderTexture = this.device.createTexture({
            size: [1, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        device.queue.writeTexture(
            {texture: placeholderTexture},
            new Uint8Array([230, 230, 230, 255]),
            {bytesPerRow: 4},
            [1, 1],
        );
        this.placeholderTexture = placeholderTexture;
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
            size: 64 + 4 + 12,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
        });

        const bindings = new GpuCharacterBindings({
            device: this.device,
            texture: this.placeholderTexture,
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
        this.placeholderTexture.destroy();
    }
}