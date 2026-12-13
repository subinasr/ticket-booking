export const TEST_DATABASE_URL =
    process.env.TEST_DATABASE_URL ?? "postgres://ticket:ticket@localhost:5432/ticket_booking_test";

export function adminDatabaseUrl(): string {
    const url = new URL(TEST_DATABASE_URL);
    url.pathname = "/postgres";
    return url.toString();
}

export function testDatabaseName(): string {
    return new URL(TEST_DATABASE_URL).pathname.slice(1);
}
