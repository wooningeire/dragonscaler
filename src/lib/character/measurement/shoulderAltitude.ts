export const normalizeShoulderY = ({
    shoulderY,
    groundY,
}: {
    shoulderY: unknown,
    groundY: number,
}) => {
    if (
        typeof shoulderY !== "number"
        || !Number.isFinite(shoulderY)
        || shoulderY <= 0
        || shoulderY > 1
        || !Number.isFinite(groundY)
        || groundY < 0
        || groundY >= 1
        || shoulderY <= groundY
    ) {
        return null;
    }

    return shoulderY;
};
