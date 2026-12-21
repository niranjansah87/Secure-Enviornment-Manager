export interface ApiError {
    error: {
        code: string;
        message: string;
        details?: unknown;
    };
}
export declare const ErrorCodes: {
    readonly INVALID_CREDENTIALS: "INVALID_CREDENTIALS";
    readonly TOKEN_EXPIRED: "TOKEN_EXPIRED";
    readonly TOKEN_INVALID: "TOKEN_INVALID";
    readonly SESSION_REVOKED: "SESSION_REVOKED";
    readonly ACCOUNT_LOCKED: "ACCOUNT_LOCKED";
    readonly MUST_CHANGE_PASSWORD: "MUST_CHANGE_PASSWORD";
    readonly REFRESH_TOKEN_REUSED: "REFRESH_TOKEN_REUSED";
    readonly INSUFFICIENT_PERMISSIONS: "INSUFFICIENT_PERMISSIONS";
    readonly NOT_FOUND: "NOT_FOUND";
    readonly ALREADY_EXISTS: "ALREADY_EXISTS";
    readonly VALIDATION_ERROR: "VALIDATION_ERROR";
    readonly INVALID_INPUT: "INVALID_INPUT";
    readonly RATE_LIMIT_EXCEEDED: "RATE_LIMIT_EXCEEDED";
    readonly INTERNAL_ERROR: "INTERNAL_ERROR";
    readonly CRYPTO_ERROR: "CRYPTO_ERROR";
};
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
//# sourceMappingURL=errors.d.ts.map