// Run: npx dotenv -e .env -- node --import tsx scripts/seed-madhubani.mts
// Creates three inactive RWD division entries for Madhubani district, Bihar.
// Only divisions verified on the official district page are added.
import { Client, Databases } from "node-appwrite";

const client = new Client()
  .setEndpoint(process.env.APPWRITE_ENDPOINT!)
  .setProject(process.env.APPWRITE_PROJECT_ID!)
  .setKey(process.env.APPWRITE_API_KEY!);

const db = new Databases(client);
const databaseId = process.env.APPWRITE_DATABASE_ID!;
const collectionId = process.env.APPWRITE_AUTHORITIES_COLLECTION_ID!;

const now = new Date().toISOString();
const source = "https://madhubani.nic.in/department/district-level-officers/";
const verifiedAt = now.slice(0, 10);

const divisions = [
  { id: "rwd-madhubani", name: "EE RWD Madhubani", email: "eerwdmadhubani@gmail.com" },
  { id: "rwd-jaynagar", name: "EE RWD Jaynagar", email: "rwdjainagar@gmail.com" },
  { id: "rwd-benipatti", name: "EE RWD Benipatti", email: "rwdbenipatti@gmail.com" },
];

for (const division of divisions) {
  try {
    await db.createDocument(databaseId, collectionId, division.id, {
      name: division.name,
      state: "Bihar",
      district: "Madhubani",
      category: "rural_roads",
      channel: ["online", "in_person", "post", "helpline"],
      email: division.email,
      active: false,
      source_url: source,
      verified_at: verifiedAt,
      created_at: now,
      updated_at: now,
    });
    console.log(`Created: ${division.id}`);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status === 409) {
      console.log(`Already exists: ${division.id}`);
    } else {
      console.error(`Error for ${division.id}:`, error);
    }
  }
}
