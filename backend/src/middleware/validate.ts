import type { RequestHandler } from "express";
import type { ZodType } from "zod";

// replace the schema with typed result
export function validateBody<T>(schema: ZodType<T>): RequestHandler {
    return (req, _res, next) => {
        req.body = schema.parse(req.body);
        next();
    };
}
