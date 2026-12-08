export type AffineMat = readonly [
    a: number,
    b: number,
    c: number,
    d: number,
    x: number,
    y: number,
];

export const parseAffineMat = (value: number[]): AffineMat | null => {
    if (!Array.isArray(value) || value.length !== 6) return null;
    const [a, b, c, d, x, y] = value;
    const transform: AffineMat = [a, b, c, d, x, y];
    return transform.every(Number.isFinite) ? transform : null;
};
