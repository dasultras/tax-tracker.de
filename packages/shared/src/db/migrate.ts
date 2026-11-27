import { createDatabase, migrateDatabase } from "./index";
import { databasePath } from "./paths";

const database = createDatabase(databasePath);

try {
  migrateDatabase(database);
  console.log("Database migrations applied.");
} finally {
  database.$client.close();
}
