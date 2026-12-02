struct VertOut {
    @builtin(position) pos_builtin: vec4f,
    @location(0) pos: vec2f,
}

// @group(0) @binding(0) var<uniform> params: QuadParams;
// @group(1) @binding(0) var textureSampler: sampler;
// @group(1) @binding(1) var textureSource: texture_2d<f32>;
// @group(2) @binding(0) var<uniform> camera: Camera;
// @group(3) @binding(0) var diffuse_texture: texture_2d<f32>;

@vertex
fn vert(
    @location(0) pos: vec2f,
) -> VertOut {
    var out: VertOut;

    out.pos_builtin = vec4f(pos, 0, 1);
    out.pos = pos;

    return out;
}

@fragment
fn frag(
    in: VertOut,
) -> @location(0) vec4f {
    return vec4f(in.pos, 0.5, 1);
}