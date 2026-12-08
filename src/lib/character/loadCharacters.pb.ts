import type PocketBase from "pocketbase";
import {
    Collections,
    type AccountRecord,
    type IdentityRecord,
} from "#lib/pb/PocketBaseTypes.ts";
import {
    CHARACTER_IMAGE_THUMB_SIZE,
    getPocketbaseFileUrl,
} from "#lib/pb/pocketbase.ts";
import { isRecordId, loadOptionalRecords } from "#lib/pb/util.ts";
import { Character } from "./Character.svelte.ts";
import { CharacterImage, type Dimensions } from "./CharacterImage.svelte.ts";
import {
    CHARACTER_FORMS_COLLECTION_NAME,
    CHARACTERS_COLLECTION_NAME,
    LEGACY_BASELINES_COLLECTION,
    REFERENCE_IMAGES_COLLECTION_NAME,
    type CharacterFormRecord,
    type CharacterRecord,
    type LegacyBaselineRecord,
    type ReferenceImageRecord,
} from "./CharacterRecords.ts";
import { parseAffineMat } from "./AffineMat.ts";
import {
    identitySummary,
    legacyIdentitySummary,
    loadAccountsById,
} from "./Identity.pb.ts";
import { Baseline } from "./measurement/Baseline.svelte.ts";
import { normalizeShoulderY } from "./measurement/shoulderAltitude.ts";


const collectAccountIds = (
    characters: CharacterRecord[],
    identities: IdentityRecord[],
) => {
    const accountIds = new Set<string>();

    for (const character of characters) {
        if (isRecordId(character.owner_id)) accountIds.add(character.owner_id);
    }

    for (const identity of identities) {
        for (const accountId of identity.account_ids ?? []) {
            if (isRecordId(accountId)) accountIds.add(accountId);
        }
    }

    return accountIds;
};


const groupFormsByCharacterId = (forms: CharacterFormRecord[]) => {
    const formsByCharacterId = new Map<string, CharacterFormRecord[]>();

    for (const form of forms) {
        const formsForCharacter = formsByCharacterId.get(form.character_id) ?? [];
        formsForCharacter.push(form);
        formsByCharacterId.set(form.character_id, formsForCharacter);
    }

    return formsByCharacterId;
};


const selectDefaultForm = (forms: CharacterFormRecord[]) => {
    return forms.find(form => form.is_default)
        ?? forms[0]
        ?? null;
};


const selectLegacyBaseline = (
    baselines: LegacyBaselineRecord[],
    characterId: string,
    formId: string | null,
) => {
    if (formId !== null) {
        const formBaseline = baselines.find(baseline => (
            baseline.character_form_id === formId
            && baseline.is_default
        )) ?? baselines.find(baseline => baseline.character_form_id === formId);

        if (formBaseline !== undefined) return formBaseline;
    }

    const characterBaselines = baselines.filter(baseline => baseline.character_id === characterId);

    return characterBaselines.find(baseline => (
        baseline.is_default
        && baseline.character_form_id === undefined
    )) ?? characterBaselines.find(baseline => baseline.is_default)
        ?? characterBaselines[0]
        ?? null;
};


const selectReferenceImage = (
    form: CharacterFormRecord | null,
    referenceImagesById: Map<string, ReferenceImageRecord>,
) => {
    for (const referenceImageId of form?.reference_image_ids ?? []) {
        const referenceImage = referenceImagesById.get(referenceImageId);

        if (referenceImage !== undefined) return referenceImage;
    }

    return null;
};


const resolveCharacterIdentities = (
    identityIds: string[],
    identitiesById: Map<string, IdentityRecord>,
    accountsById: Map<string, AccountRecord>,
) => {
    return identityIds
        .map(identityId => identitiesById.get(identityId) ?? null)
        .filter(identity => identity !== null)
        .map(identity => identitySummary(identity, accountsById));
};


const getLegacyImageSource = (characterData: CharacterRecord) => {
    if (characterData.image === undefined || characterData.image === "") return null;

    return {
        collection: CHARACTERS_COLLECTION_NAME,
        recordId: characterData.id,
        filename: characterData.image,
    };
};


const referenceImageDimensions = (referenceImage: ReferenceImageRecord | null): Dimensions | null => {
    const width = referenceImage?.width_px ?? null;
    const height = referenceImage?.height_px ?? null;

    if (width === null || height === null || width <= 0 || height <= 0) {
        return null;
    }

    return {
        width,
        height,
    };
};


export const loadCharacters = async (pb: PocketBase) => {
    const [
        characterRecords,
        legacyBaselines,
        characterForms,
        referenceImages,
        identities,
    ] = await Promise.all([
        pb.collection(CHARACTERS_COLLECTION_NAME).getFullList<CharacterRecord>(),
        loadOptionalRecords<LegacyBaselineRecord>(pb, LEGACY_BASELINES_COLLECTION),
        loadOptionalRecords<CharacterFormRecord>(pb, CHARACTER_FORMS_COLLECTION_NAME),
        loadOptionalRecords<ReferenceImageRecord>(pb, REFERENCE_IMAGES_COLLECTION_NAME),
        loadOptionalRecords<IdentityRecord>(pb, Collections.Identities),
    ]);

    const accountIds = collectAccountIds(characterRecords, identities);
    const accountsById = await loadAccountsById(pb, accountIds);
    const identitiesById = new Map(identities.map(identity => [identity.id, identity]));
    const referenceImagesById = new Map(referenceImages.map(image => [image.id, image]));
    const formsByCharacterId = groupFormsByCharacterId(characterForms);
    const characters: Character[] = [];

    for (const characterData of characterRecords) {
        const form = selectDefaultForm(formsByCharacterId.get(characterData.id) ?? []);
        const legacyBaseline = selectLegacyBaseline(
            legacyBaselines,
            characterData.id,
            form?.id ?? null,
        );
        const referenceImage = selectReferenceImage(
            form,
            referenceImagesById,
        );
        const accentColor = referenceImage?.accent_color ?? "";
        const ownerIdentities = resolveCharacterIdentities(
            characterData.owner_identity_ids ?? [],
            identitiesById,
            accountsById,
        );
        const legacyOwner = isRecordId(characterData.owner_id)
            ? accountsById.get(characterData.owner_id) ?? null
            : null;
        const sonaIdentities = resolveCharacterIdentities(
            characterData.sona_identity_ids ?? [],
            identitiesById,
            accountsById,
        );

        if (ownerIdentities.length === 0 && legacyOwner !== null) {
            ownerIdentities.push(legacyIdentitySummary(legacyOwner));
        }

        const storedMeasurements = referenceImage?.measurements ?? [];
        const hasStoredMeasurements = storedMeasurements.length > 0;
        const measurements = hasStoredMeasurements
            ? storedMeasurements.map(measurement => new Baseline({
                id: measurement.id,
                points: measurement.points,
                targetLength: form?.length_meters ?? legacyBaseline?.length_meters,
                measurementUnit: form?.length_unit,
                descriptor: measurement.descriptor,
                referenceSizingMethod: measurement.reference_sizing_method,
                pixelMeasurementPx: measurement.pixel_measurement_px ?? null,
            }))
            : [new Baseline({
                points: referenceImage?.baseline_points ?? legacyBaseline?.points,
                descriptor: referenceImage?.baseline_descriptor ?? legacyBaseline?.descriptor,
                targetLength: form?.length_meters ?? legacyBaseline?.length_meters,
                measurementUnit: form?.length_unit,
                referenceSizingMethod: referenceImage?.reference_sizing_method,
                pixelMeasurementPx: referenceImage?.pixel_measurement_px ?? null,
            })];
        let shoulderMeasurementId = referenceImage?.shoulder_measurement_id ?? null;
        if (!hasStoredMeasurements) {
            const ground = referenceImage?.anchor_point ?? {x: 0.5, y: 0};
            const shoulderY = normalizeShoulderY({
                shoulderY: referenceImage?.shoulder_y,
                groundY: ground.y,
            });
            if (shoulderY !== null) {
                const shoulderMeasurement = new Baseline({
                    points: [ground, {x: ground.x, y: shoulderY}],
                    descriptor: "to shoulder",
                    targetLength: measurements[0].targetLength,
                    measurementUnit: measurements[0].measurementUnit,
                });
                measurements.push(shoulderMeasurement);
                shoulderMeasurementId = shoulderMeasurement.id;
            }
        }
        const character = new Character({
            id: characterData.id,
            image: null,
            imageDimensions: referenceImageDimensions(referenceImage),
            imageAccentColor: /^[0-9a-f]{6}$/i.test(accentColor)
                ? Number.parseInt(accentColor, 16)
                : null,
            name: characterData.name,
            transform: parseAffineMat(form?.transform),
            measurements,
            referenceMeasurementId: hasStoredMeasurements
                ? referenceImage?.reference_measurement_id
                : measurements[0].id,
            shoulderMeasurementId,
            formId: form?.id ?? null,
            referenceImageIds: form?.reference_image_ids ?? [],
            ownerIdentities,
            sonaIdentities,
            uploaded: true,
        });

        const imageSource = referenceImage === null
            ? getLegacyImageSource(characterData)
            : {
                collection: REFERENCE_IMAGES_COLLECTION_NAME,
                recordId: referenceImage.id,
                filename: referenceImage.image,
            };

        if (imageSource !== null) {
            const characterImageUrl = getPocketbaseFileUrl({
                ...imageSource,
                thumb: CHARACTER_IMAGE_THUMB_SIZE,
            });

            void CharacterImage.fromUrl(
                characterImageUrl,
                imageSource.filename,
                {
                    flippedHorizontally: referenceImage?.flipped_horizontally ?? false,
                    dimensions: character.imageDimensions,
                },
            )
                .then(image => {
                    character.image = image;
                    character.imageDimensions = image.dimensions;
                })
                .catch(error => console.error(error));
        }

        characters.push(character);
    }

    return characters;
};
