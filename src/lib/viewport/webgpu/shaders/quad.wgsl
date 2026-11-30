struct Camera {
    viewProj: mat4x4f,
    screenToClip: mat4x4f,
};

struct QuadParams {
    worldSpace: f32,
    flipX: f32,
    rect: vec4f,
    tint: vec4f,
};

struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
    @location(1) tint: vec4f,
};

@group(0) @binding(0) var<uniform> params: QuadParams;
@group(1) @binding(0) var textureSampler: sampler;
@group(1) @binding(1) var textureSource: texture_2d<f32>;
@group(2) @binding(0) var<uniform> camera: Camera;

@vertex
fn vertex(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
    let quad = array<vec2f, 6>(
        vec2f(0, 0),
        vec2f(1, 0),
        vec2f(0, 1),
        vec2f(0, 1),
        vec2f(1, 0),
        vec2f(1, 1),
    );

    let uv = quad[vertexIndex];
    let position = vec4f(params.rect.xy + uv * params.rect.zw, 0, 1);

    var output: VertexOutput;
    if (params.worldSpace != 0) {
        output.position = camera.viewProj * position;
    } else {
        output.position = camera.screenToClip * position;
    }
    output.uv = vec2f(select(uv.x, 1.0 - uv.x, params.flipX != 0), uv.y);
    output.tint = params.tint;
    return output;
}

@fragment
fn fragment(input: VertexOutput) -> @location(0) vec4f {
    return textureSample(textureSource, textureSampler, input.uv) * input.tint;
}

@fragment
fn multiplyFragment(input: VertexOutput) -> @location(0) vec4f {
    let color = textureSample(textureSource, textureSampler, input.uv) * input.tint;

    return vec4f(
        color.rgb * color.a,
        color.a,
    );
}
