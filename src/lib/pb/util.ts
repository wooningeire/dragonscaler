import type PocketBase from "pocketbase";
import type { PocketbaseCommonRecord } from "./PocketBaseTypes.ts";


type PocketBaseWritePayload = Record<string, unknown>;


const RECORD_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const RECORD_ID_LENGTH = 15;

export const POCKETBASE_WRITE_OPTIONS = {
    requestKey: null,
};


export const isPocketBaseStatusError = (
    error: unknown,
    status: number,
) => {
    return typeof error === "object"
        && error !== null
        && "status" in error
        && (error as {status?: number}).status === status;
};


export const isRecordId = (recordId: string | null | undefined): recordId is string => {
    return recordId !== null
        && recordId !== undefined
        && recordId !== "";
};


export const createRecordId = () => {
    const randomValues = new Uint8Array(RECORD_ID_LENGTH);
    globalThis.crypto.getRandomValues(randomValues);

    return [...randomValues]
        .map(value => RECORD_ID_ALPHABET[value % RECORD_ID_ALPHABET.length])
        .join("");
};


export const ensureRecordId = (recordId: string | null | undefined) => {
    return isRecordId(recordId)
        ? recordId
        : createRecordId();
};


const pocketBaseFieldError = (
    error: unknown,
    fieldName: string,
) => {
    if (typeof error !== "object" || error === null) return null;

    const response = (error as {
        response?: {
            data?: Record<string, {
                code?: unknown,
                message?: unknown,
            }>,
        },
    }).response;

    return response?.data?.[fieldName] ?? null;
};


const errorText = (value: unknown) => {
    return typeof value === "string"
        ? value.toLowerCase()
        : "";
};


const isDuplicateRecordIdError = (error: unknown) => {
    if (!isPocketBaseStatusError(
        error,
        400,
    )) {
        return false;
    }

    const idError = pocketBaseFieldError(
        error,
        "id",
    );
    const code = errorText(idError?.code);
    const message = errorText(idError?.message);

    return code.includes("unique")
        || message.includes("unique");
};


export const loadOptionalRecords = async <RecordType>(
    pb: PocketBase,
    collection: string,
    options: {
        filter?: string,
        sort?: string,
    } = {},
) => {
    try {
        return await pb.collection(collection).getFullList<RecordType>(options);
    } catch (error) {
        if (isPocketBaseStatusError(error, 404)) return [];

        throw error;
    }
};


export const createOrUpdateRecord = async <RecordType extends PocketbaseCommonRecord>(
    pb: PocketBase,
    collection: string,
    id: string,
    createData: PocketBaseWritePayload,
    updateData: PocketBaseWritePayload = createData,
) => {
    try {
        return await pb.collection(collection).create<RecordType>(
            {
                id,
                ...createData,
            },
            POCKETBASE_WRITE_OPTIONS,
        );
    } catch (error) {
        if (!isDuplicateRecordIdError(error)) throw error;

        return await pb.collection(collection).update<RecordType>(
            id,
            updateData,
            POCKETBASE_WRITE_OPTIONS,
        );
    }
};


export const updateOrCreateRecord = async <RecordType extends PocketbaseCommonRecord>(
    pb: PocketBase,
    collection: string,
    id: string,
    updateData: PocketBaseWritePayload,
    createData: PocketBaseWritePayload = updateData,
) => {
    try {
        return await pb.collection(collection).update<RecordType>(
            id,
            updateData,
            POCKETBASE_WRITE_OPTIONS,
        );
    } catch (error) {
        if (!isPocketBaseStatusError(error, 404)) throw error;

        try {
            await pb.collection(collection).getOne(
                id,
                POCKETBASE_WRITE_OPTIONS,
            );
        } catch (lookupError) {
            if (!isPocketBaseStatusError(lookupError, 404)) throw lookupError;

            return await createOrUpdateRecord<RecordType>(
                pb,
                collection,
                id,
                createData,
                updateData,
            );
        }

        // PocketBase masks update-rule rejection as 404 even when public reads find the record.
        throw error;
    }
};


export const deleteRecordIfExists = async (
    pb: PocketBase,
    collection: string,
    id: string,
) => {
    try {
        await pb.collection(collection).delete(
            id,
            POCKETBASE_WRITE_OPTIONS,
        );
    } catch (error) {
        if (isPocketBaseStatusError(error, 404)) return;

        throw error;
    }
};
