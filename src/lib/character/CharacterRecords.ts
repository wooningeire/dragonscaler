import type { PocketbaseCommonRecord } from "#lib/pb/PocketBaseTypes.ts";
import type { AffineMat } from "./AffineMat.ts";
import type { Point } from "./measurement/Point.ts";
import type { MeasurementUnit } from "./measurement/measurementUnits.ts";
import type { ReferenceSizingMethod } from "./measurement/referenceSizing.ts";


export const CHARACTERS_COLLECTION_NAME = "dragonscaler_characters";
export const CHARACTER_FORMS_COLLECTION_NAME = "dragonscaler_character_forms";
export const REFERENCE_IMAGES_COLLECTION_NAME = "dragonscaler_reference_images";
export const LEGACY_BASELINES_COLLECTION = "dragonscaler_baselines";


export type CharacterRecord = {
    name: string,
    image?: string,
    owner_id?: string,
    owner_identity_ids?: string[],
    sona_identity_ids?: string[],
} & PocketbaseCommonRecord;


export type CharacterMeasurementRecord = {
    id: string,
    points: Point[],
    descriptor: string,
    reference_sizing_method?: ReferenceSizingMethod | null,
    pixel_measurement_px?: number | null,
};


export type ReferenceImageRecord = {
    image: string,
    accent_color?: string | null,
    caption?: string,
    /** Legacy start point for shoulder measurements. */
    anchor_point?: Point,
    /** Bottom-up normalized image coordinate. */
    shoulder_y?: number | null,
    baseline_points?: Point[],
    baseline_descriptor?: string,
    rotation_deg?: number,
    flipped_horizontally?: boolean,
    width_px?: number | null,
    height_px?: number | null,
    reference_sizing_method?: ReferenceSizingMethod | null,
    pixel_measurement_px?: number | null,
    measurements?: CharacterMeasurementRecord[],
    reference_measurement_id?: string | null,
    shoulder_measurement_id?: string | null,
} & PocketbaseCommonRecord;

export type CharacterFormRecord = {
    character_id: string,
    name?: string,
    is_default?: boolean,
    length_meters?: number,
    length_unit?: MeasurementUnit,
    transform?: AffineMat | null,
    reference_image_ids?: string[],
} & PocketbaseCommonRecord;

export type LegacyBaselineRecord = {
    character_id?: string,
    character_form_id?: string,
    is_default: boolean,
    points?: Point[],
    descriptor?: string,
    length_meters?: number,
} & PocketbaseCommonRecord;
