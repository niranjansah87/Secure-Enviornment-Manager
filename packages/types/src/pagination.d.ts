export interface PaginatedResponse<T> {
    data: T[];
    meta: {
        page: number;
        limit: number;
        total: number;
        total_pages: number;
    };
}
export interface PaginationQuery {
    page?: number;
    limit?: number;
}
//# sourceMappingURL=pagination.d.ts.map