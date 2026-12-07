import type PocketBase from "pocketbase";
import {
    POCKETBASE_WRITE_OPTIONS,
    createOrUpdateRecord,
    createRecordId,
    deleteRecordIfExists,
    ensureRecordId,
    isRecordId,
    loadOptionalRecords,
    updateOrCreateRecord,
} from "#lib/pb/util.ts";
import type { Character } from "./Character.svelte.ts";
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
import type { IdentityPersistence } from "./Identity.pb.ts";


export const canEditCharacter = (
    character: Character,
    accountId: string | null,
) => {
    return accountId !== null && character.ownerIdentities.some(
        identity => identity.accountId === accountId,
    );
};


const characterWriteData = (
    character: Character,
    ownerIdentityIds: string[],
) => {
    return {
        name: character.name,
        owner_identity_ids: ownerIdentityIds,
        sona_identity_ids: character.sonaIdentities.map(identity => identity.id),
    };
};


const defaultFormWriteData = (
    characterId: string,
    character: Character,
    referenceImageId: string,
) => {
    return {
        character_id: characterId,
        name: "Default",
        is_default: true,
        length_meters: character.baseline.targetLength,
        length_unit: character.baseline.measurementUnit,
        reference_image_ids: [referenceImageId],
    };
};


export class CharacterPersistence {
    private readonly characterWrites = new WeakMap<Character, Promise<unknown>>();


    constructor(
        private readonly pb: PocketBase,
        private readonly identities: IdentityPersistence,
    ) {}

    async createCharacter(
        character: Character,
        accountId: string | null,
    ) {
        return await this.runExclusiveCharacterWrite(character, async () => {
            const ownerIdentityIds = await this.resolveOwnerIdentityIds(character, accountId);
            const characterId = ensureRecordId(character.id);
            character.id = characterId;
            const characterData = characterWriteData(
                character,
                ownerIdentityIds,
            );
            const characterRecord = await createOrUpdateRecord<CharacterRecord>(
                this.pb,
                CHARACTERS_COLLECTION_NAME,
                characterId,
                characterData,
            );

            const referenceImageId = await this.saveReferenceImage(character);
            const formId = ensureRecordId(character.formId);
            character.formId = formId;
            await createOrUpdateRecord<CharacterFormRecord>(
                this.pb,
                CHARACTER_FORMS_COLLECTION_NAME,
                formId,
                defaultFormWriteData(
                    characterRecord.id,
                    character,
                    referenceImageId,
                ),
            );

            character.referenceImageIds = [referenceImageId];
            character.uploaded = true;

            return characterRecord;
        });
    }

    async updateCharacter(
        character: Character,
        accountId: string | null,
    ) {
        return await this.runExclusiveCharacterWrite(character, async () => {
            if (!isRecordId(character.id)) throw new Error("character has no id");
            if (!canEditCharacter(character, accountId)) {
                throw new Error("current account does not own this character");
            }

            const ownerIdentityIds = await this.resolveOwnerIdentityIds(character, accountId);
            await this.pb.collection(CHARACTERS_COLLECTION_NAME).update(
                character.id,
                characterWriteData(
                    character,
                    ownerIdentityIds,
                ),
                POCKETBASE_WRITE_OPTIONS,
            );

            const referenceImageId = await this.saveReferenceImage(character);

            if (isRecordId(character.formId)) {
                await updateOrCreateRecord<CharacterFormRecord>(
                    this.pb,
                    CHARACTER_FORMS_COLLECTION_NAME,
                    character.formId,
                    defaultFormWriteData(
                        character.id,
                        character,
                        referenceImageId,
                    ),
                );
            } else {
                const formId = createRecordId();
                character.formId = formId;
                await createOrUpdateRecord<CharacterFormRecord>(
                    this.pb,
                    CHARACTER_FORMS_COLLECTION_NAME,
                    formId,
                    defaultFormWriteData(
                        character.id,
                        character,
                        referenceImageId,
                    ),
                );
            }

            character.referenceImageIds = [referenceImageId];

            return character;
        });
    }

    async deleteCharacter(character: Character) {
        return await this.runExclusiveCharacterWrite(character, async () => {
            if (!isRecordId(character.id)) throw new Error("character has no id");

            const characterId = character.id;
            const characterForms = await loadOptionalRecords<CharacterFormRecord>(
                this.pb,
                CHARACTER_FORMS_COLLECTION_NAME,
                {
                    filter: this.pb.filter(
                        "character_id = {:characterId}",
                        {characterId},
                    ),
                },
            );
            const characterFormIds = new Set(
                characterForms
                    .map(form => form.id)
                    .filter(isRecordId),
            );
            const referenceImageIds = new Set(
                character.referenceImageIds.filter(isRecordId),
            );
            const legacyBaselines = await loadOptionalRecords<LegacyBaselineRecord>(
                this.pb,
                LEGACY_BASELINES_COLLECTION,
            );

            if (isRecordId(character.formId)) {
                characterFormIds.add(character.formId);
            }

            for (const form of characterForms) {
                for (const referenceImageId of form.reference_image_ids ?? []) {
                    if (isRecordId(referenceImageId)) {
                        referenceImageIds.add(referenceImageId);
                    }
                }
            }

            const legacyBaselineIds = legacyBaselines
                .filter(baseline => (
                    baseline.character_id === characterId
                    || (
                        isRecordId(baseline.character_form_id)
                        && characterFormIds.has(baseline.character_form_id)
                    )
                ))
                .map(baseline => baseline.id)
                .filter(isRecordId);

            await Promise.all(legacyBaselineIds.map(id => deleteRecordIfExists(
                this.pb,
                LEGACY_BASELINES_COLLECTION,
                id,
            )));
            await Promise.all([...characterFormIds].map(id => deleteRecordIfExists(
                this.pb,
                CHARACTER_FORMS_COLLECTION_NAME,
                id,
            )));
            await Promise.all([...referenceImageIds].map(id => deleteRecordIfExists(
                this.pb,
                REFERENCE_IMAGES_COLLECTION_NAME,
                id,
            )));
            await deleteRecordIfExists(
                this.pb,
                CHARACTERS_COLLECTION_NAME,
                characterId,
            );

            character.id = null;
            character.formId = null;
            character.referenceImageIds = [];
            character.uploaded = false;
        });
    }

    private async resolveOwnerIdentityIds(
        character: Character,
        accountId: string | null,
    ) {
        const ownerIdentityIds = character.ownerIdentities
            .map(identity => identity.identityId)
            .filter(isRecordId);
        const legacyCurrentAccountIndex = character.ownerIdentities.findIndex(identity => (
            accountId !== null
            && identity.identityId === null
            && identity.accountId === accountId
        ));

        if (legacyCurrentAccountIndex >= 0) {
            const currentIdentity = await this.identities.getDefaultIdentity(accountId);
            character.ownerIdentities[legacyCurrentAccountIndex] = currentIdentity;
            ownerIdentityIds.push(currentIdentity.identityId!);
        }

        if (ownerIdentityIds.length === 0) throw new Error("character has no owner identity");

        return [...new Set(ownerIdentityIds)];
    }

    private async saveReferenceImage(character: Character) {
        if (character.image === null) throw new Error("character has no image");

        const existingReferenceImageId = character.referenceImageIds[0];
        const referenceImageData = {
            anchor_point: character.anchor,
            shoulder_y: character.validShoulderY,
            baseline_points: character.baseline.points,
            baseline_descriptor: character.baseline.descriptor,
            flipped_horizontally: character.image.flippedHorizontally,
            width_px: character.image.dimensions.width,
            height_px: character.image.dimensions.height,
            reference_sizing_method: character.baseline.referenceSizingMethod,
            pixel_measurement_px: character.baseline.pixelMeasurementPx,
            measurements: character.measurements.map(measurement => ({
                id: measurement.id,
                points: measurement.points,
                descriptor: measurement.descriptor,
                reference_sizing_method: measurement.referenceSizingMethod,
                pixel_measurement_px: measurement.pixelMeasurementPx,
            })),
            reference_measurement_id: character.referenceMeasurementId,
            shoulder_measurement_id: character.shoulderMeasurementId,
        };
        const referenceImageCreateData = {
            ...referenceImageData,
            image: character.image.file,
        };

        if (isRecordId(existingReferenceImageId)) {
            await updateOrCreateRecord<ReferenceImageRecord>(
                this.pb,
                REFERENCE_IMAGES_COLLECTION_NAME,
                existingReferenceImageId,
                character.image.hasObjectUrl ? referenceImageCreateData : referenceImageData,
                referenceImageCreateData,
            );

            return existingReferenceImageId;
        }

        // Allocate ids before network writes so a retry targets the same records.
        const referenceImageId = createRecordId();
        character.referenceImageIds = [referenceImageId];
        await createOrUpdateRecord<ReferenceImageRecord>(
            this.pb,
            REFERENCE_IMAGES_COLLECTION_NAME,
            referenceImageId,
            referenceImageCreateData,
        );

        return referenceImageId;
    }

    private runExclusiveCharacterWrite<Result>(
        character: Character,
        write: () => Promise<Result>,
    ) {
        const existingWrite = this.characterWrites.get(character);
        if (existingWrite !== undefined) return existingWrite as Promise<Result>;

        const writePromise = write().finally(() => {
            if (this.characterWrites.get(character) === writePromise) {
                this.characterWrites.delete(character);
            }
        });
        this.characterWrites.set(
            character,
            writePromise,
        );

        return writePromise;
    }
}
