// create users table using pgTable with schemas- id, firstNmae, lastName, email, password, salt,  emailVerified, createdAt, updatedAt with types uuid, varchar, varchar, varchar, varchar, varchar, boolean, timestamp, timestamp, import these from drizzle-orm/pg-core


import { uuid, varchar, timestamp, boolean, pgTable, text } from 'drizzle-orm/pg-core'

export const usersTable = pgTable('users', {
    id: uuid("id").primaryKey().defaultRandom(),

    firstName: varchar("first_name", { length: 25 }),
    lastName: varchar("last_name", { length: 25 }),

    profileImageURL: text("profile_image_url"),

    email: varchar("email", { length: 322 }).notNull(),
    emailVerified: boolean("email_verified").default(false).notNull(),

    password: varchar("password", { length: 66 }),
    salt: text("salt"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").$onUpdate(() => new Date()),
})