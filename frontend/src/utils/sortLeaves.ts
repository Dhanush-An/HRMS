/**
 * Sorts leave requests in reverse chronological order so the latest request appears first.
 */
export const sortLeavesNewestFirst = <T extends {
    createdAt?: string;
    appliedOn?: string;
    _id?: string;
    id?: string;
}>(leaves: T[]): T[] => {
    if (!Array.isArray(leaves)) return [];

    const getTimestamp = (leave: T): number => {
        if (leave.createdAt) {
            const createdTs = new Date(leave.createdAt).getTime();
            if (!Number.isNaN(createdTs)) return createdTs;
        }
        if (leave.appliedOn) {
            const appliedTs = new Date(leave.appliedOn).getTime();
            if (!Number.isNaN(appliedTs)) return appliedTs;
        }
        return 0;
    };

    return [...leaves].sort((a, b) => {
        const diff = getTimestamp(b) - getTimestamp(a);
        if (diff !== 0) return diff;
        const idA = String(a._id || a.id || '');
        const idB = String(b._id || b.id || '');
        return idB > idA ? 1 : idB < idA ? -1 : 0;
    });
};

