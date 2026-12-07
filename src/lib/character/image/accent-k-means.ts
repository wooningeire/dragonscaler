import {clamp} from "#lib/math.ts";


const N_SAMPLES_IN_DIRECTION = 125;

const N_KMEANS_CLUSTERS = 5;
const N_MAX_KMEANS_ITERATIONS = 512;
const KMEANS_STOP_TOLERANCE = 1e-6;

const srgbToOklab = (rgb: number[]) => {
    const rLinear = rgb[0] ** 2.2;
    const gLinear = rgb[1] ** 2.2;
    const bLinear = rgb[2] ** 2.2;
    
    const l = 0.4122214708 * rLinear + 0.5363325363 * gLinear + 0.0514459929 * bLinear;
	const m = 0.2119034982 * rLinear + 0.6806995451 * gLinear + 0.1073969566 * bLinear;
	const s = 0.0883024619 * rLinear + 0.2817188376 * gLinear + 0.6299787005 * bLinear;

    const lCbrt = Math.cbrt(l);
    const mCbrt = Math.cbrt(m);
    const sCbrt = Math.cbrt(s);

    const okl = 0.2104542553 * lCbrt + 0.7936177850 * mCbrt - 0.0040720468 * sCbrt;
    const oka = 1.9779984951 * lCbrt - 2.4285922050 * mCbrt + 0.4505937099 * sCbrt;
    const okb = 0.0259040371 * lCbrt + 0.7827717662 * mCbrt - 0.8086757660 * sCbrt;

    return [okl, oka, okb];
};

const oklabToSrgb = (lab: number[]) => {
    const lCbrt = lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2];
    const mCbrt = lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2];
    const sCbrt = lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2];

    const l = lCbrt * lCbrt * lCbrt;
    const m = mCbrt * mCbrt * mCbrt;
    const s = sCbrt * sCbrt * sCbrt;

    const rLinear = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLinear = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLinear = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    const r = clamp(rLinear, 0, 1) ** (1 / 2.2);
    const g = clamp(gLinear, 0, 1) ** (1 / 2.2);
    const b = clamp(bLinear, 0, 1) ** (1 / 2.2);
    
    return [r, g, b];
};


export const findAccent = (bitmap: ImageBitmap) => {    
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);


    const imageData = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const samples: number[][] = [];
    const sampleAlphas: number[] = [];
    for (let nSampleY = 0; nSampleY < N_SAMPLES_IN_DIRECTION; nSampleY++) {
        for (let nSampleX = 0; nSampleX < N_SAMPLES_IN_DIRECTION; nSampleX++) {
            let sampleX = Math.floor((nSampleX + Math.random()) * bitmap.width / N_SAMPLES_IN_DIRECTION);
            let sampleY = Math.floor((nSampleY + Math.random()) * bitmap.height / N_SAMPLES_IN_DIRECTION);

            const pixelIndex = 4 * (bitmap.width * sampleY + sampleX);
            const sampleR = imageData.data[pixelIndex] / 255;
            const sampleG = imageData.data[pixelIndex + 1] / 255;
            const sampleB = imageData.data[pixelIndex + 2] / 255;
            const sampleA = imageData.data[pixelIndex + 3] / 255;

            samples.push(srgbToOklab([sampleR, sampleG, sampleB]));
            sampleAlphas.push(sampleA);
        }
    }


    // naive k-means
    let centroids = Array(N_KMEANS_CLUSTERS).fill(undefined).map(() => [0, 0, 0]);
    let clusterSizes = Array(N_KMEANS_CLUSTERS).fill(undefined).map(() => 0);

    const addSampleToCluster = (sampleIndex: number, clusterIndex: number, centroids: number[][], clusterSizes: number[]) => {
        const alpha = sampleAlphas[sampleIndex];
        clusterSizes[clusterIndex] += alpha;

        for (let componentIndex = 0; componentIndex < 3; componentIndex++) {
            centroids[clusterIndex][componentIndex] += samples[sampleIndex][componentIndex] * alpha;
        }
    };

    const takeClusterAverages = (centroids: number[][], clusterSizes: number[]) => {
        for (let clusterIndex = 0; clusterIndex < N_KMEANS_CLUSTERS; clusterIndex++) {
            if (clusterSizes[clusterIndex] === 0) continue;

            for (let componentIndex = 0; componentIndex < 3; componentIndex++) {
                centroids[clusterIndex][componentIndex] /= clusterSizes[clusterIndex];
            }
        }
    };

    const sqDiffOfSamples = (sample0: number[], sample1: number[]) => {
        let sqDiff = 0;

        for (let componentIndex = 0; componentIndex < 3; componentIndex++) {
            const diff = sample1[componentIndex] - sample0[componentIndex];
            sqDiff += diff * diff;
        }

        return sqDiff;
    };

    const closestClusterToSample = (sampleIndex: number) => {
        let argminClusterIndex = 0;
        let minSqDiff = Infinity;

        const sample = samples[sampleIndex];
        for (let clusterIndex = 0; clusterIndex < N_KMEANS_CLUSTERS; clusterIndex++) {
            const sqDiff = sqDiffOfSamples(sample, centroids[clusterIndex]);

            if (sqDiff >= minSqDiff) continue;
            argminClusterIndex = clusterIndex;
            minSqDiff = sqDiff;
        }

        return argminClusterIndex;
    };



    // initialization
    for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
        let clusterIndex = Math.floor(Math.random() * N_KMEANS_CLUSTERS);
        addSampleToCluster(sampleIndex, clusterIndex, centroids, clusterSizes);
    }
    takeClusterAverages(centroids, clusterSizes);

    // iteration
    let nIterations = 0;
    while (true) {
        const newCentroids = Array(N_KMEANS_CLUSTERS).fill(undefined).map(() => [0, 0, 0]);
        const newClusterSizes = Array(N_KMEANS_CLUSTERS).fill(undefined).map(() => 0);

        for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
            addSampleToCluster(sampleIndex, closestClusterToSample(sampleIndex), newCentroids, newClusterSizes);
        }
        takeClusterAverages(newCentroids, newClusterSizes);


        let maxCentroidChange = 0;
        for (let clusterIndex = 0; clusterIndex < N_KMEANS_CLUSTERS; clusterIndex++) {
            const centroidChange = sqDiffOfSamples(newCentroids[clusterIndex], centroids[clusterIndex]);

            if (centroidChange <= maxCentroidChange) continue;
            maxCentroidChange = centroidChange;
        }

        centroids = newCentroids;
        clusterSizes = newClusterSizes;

        if (maxCentroidChange < KMEANS_STOP_TOLERANCE) break;

        nIterations++;
        if (nIterations >= N_MAX_KMEANS_ITERATIONS) break;
    }


    // which is the largest cluster?
    let argmaxClusterIndex = 0;
    for (let clusterIndex = 1; clusterIndex < N_KMEANS_CLUSTERS; clusterIndex++) {
        if (clusterSizes[clusterIndex] < clusterSizes[argmaxClusterIndex]) continue;
        argmaxClusterIndex = clusterIndex;
    }

    return oklabToSrgb(centroids[argmaxClusterIndex]);
};