// The real word list must leave honest writing alone. When a player reports a
// name that was refused by mistake, add it here first.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { containsProfanity } from "../shared/profanity";
import { containsLink } from "../shared/clean-text";
import { ReviewSubmitSchema, SpellCreationInputSchema } from "../shared/validation";
import { VALIDATION_MESSAGES } from "../shared/constants";
import { p0GenerationRuns, p0Spells, p0Users } from "../drizzle/schema";
import { MageNameSchema } from "./routers/profile";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { requireDb } from "./db";
import { createSpell } from "./spell-pipeline";
import { getSparkBalance, grantSpark } from "./spark";
import { describeDb } from "./test/db";
import { createTestUser } from "./test/factories";
import { STRESS_CORPUS } from "./test/stress-corpus";

const list = (text: string) => text.trim().split(/\s*[,\n]\s*/);

const INDIAN_NAMES = list(`
  Aarav, Abhishek, Aditi, Aishwarya, Akash, Akshay, Akshita, Akshitha, Amit, Amrita, Anand, Ananya, Anil, Anita, Anjali, Ankit, Ankita, Anshita, Anusha, Archana, Arjun, Arpita, Ashish, Ashita, Ashok, Ashwin, Asmita
  Bhagyashree, Bharat, Bhaskar, Bhavana, Bhavya, Chaitanya, Chandra, Chandrika, Charan, Chinmay, Deepak, Deepika, Deepshikha, Devika, Dhruv, Dikshit, Dikshita, Dinesh, Divya, Durga, Faisal, Fakhruddin, Farhan, Fatima
  Ganesh, Gaurav, Gayatri, Girish, Gopal, Govind, Harish, Harshit, Harshita, Harshitha, Hemant, Hitesh, Ishita, Jagadish, Jaya, Jitendra, Kailash, Kalyan, Kamala, Karthik, Kavitha, Kiran, Kishore, Krishna, Kumar, Kunal
  Lakshita, Lakshmi, Lalitha, Lohith, Lohitha, Madhavi, Madhuri, Mahesh, Manish, Manoj, Meenakshi, Mohit, Mukesh, Murali, Nagarjuna, Naresh, Navya, Neha, Nikhil, Nikita, Nishit, Nishita, Nishitha, Nitin
  Pankaj, Parashuram, Pavan, Pooja, Prakash, Pranav, Prashant, Prashita, Praveen, Priya, Purushottam, Pushpa, Radha, Raghu, Rahul, Rajesh, Rajshitha, Rakesh, Rakshita, Rakshitha, Ramesh, Ravi, Rekha, Rishit, Rishita, Rohit, Rohitash, Rupesh
  Sachin, Sai, Sandeep, Sanjay, Saraswati, Satish, Shashank, Shashi, Sheetal, Shital, Shitala, Shivani, Shraddha, Shreya, Shubham, Siddharth, Sirisha, Sita, Smita, Sneha, Srinivas, Sudhakar, Sujatha, Sukesh, Suman, Sunita, Suresh, Sushmita, Swathi
  Tejas, Thirumani, Tirumani, Tushar, Uday, Uma, Umesh, Upasana, Vaishnavi, Varshitha, Varun, Venkatesh, Vidya, Vijay, Vikas, Vinay, Vineeth, Vishal, Vishnu, Yamini, Yash, Yashita, Yogesh
  Agarwal, Banerjee, Bhattacharya, Chakraborty, Chatterjee, Chaudhary, Deshmukh, Gandhi, Iyer, Jadeja, Khandelwal, Kulkarni, Mukherjee, Mukhopadhyay, Nigam, Nagpal, Pakhi, Patel, Rajput, Reddy, Sengupta, Sharma, Shekhawat, Sikka, Subramaniam, Varma, Yadav
`);

const HONEST_WORDS = list(`
  Scunthorpe, snigger, sniggering, niggardly, Niger, Nigeria, Nigel, cockatrice, cockatoo, peacock, weathercock, cocktail, grape, grapeshot, drape, scrape, rapeseed, rapier, rapid, therapist, therapy, trapeze, draping, scraping
  retardant, retardation, Dickens, Dickinson, Dickson, Benedick, Riddick, verdict, addict, predict, pussycat, pussyfoot, pussywillow, shiitake, Shiite, Yoshitsune, Takeshita, Kinoshita, ashitaba, mishit
  spice, spicy, conspicuous, despicable, auspicious, Pakistan, Pakistani, chinked, Chinkapin, Fagin, fugue, Fukushima, Fuchs, Fuji, fudge, function, fuchsia, count, country, encounter, cuneiform, Slough, Slutsk
  whorl, hoarfrost, bastard sword, bitumen, bits, bishop, witch, ditch, stitch, twitch, assassin, assess, class, glass, grass, bass, embassy, mass, titan, titmouse, tithe, title, analyse, canal, sextant, Sussex, Essex
  Kiki, Mikey, hiking, Wogan, dogwood, hogwood, swank, swanky, Swanker, until, (until dawn), hunt, punt, stunt, blunt, banker, tranquil, trance, transient, popcorn, thorn, corn, porcelain, torn
`);

const FANTASY = list(`
  Ember Lance, Tidewall, Moby Dick's Wake, Dick Turpin's Pistol, Pussy Willow Ward, A Chink in the Armour, Spic and Span, Assassin's Creek, Fire Retardant Cloak, The Bastard Blade, Hell's Gate, Damnation, Bloody Harvest, Death Knell, Kill the Lights, Kill Your Shadow
  Grape Shot, Rapier Wit, Rapeseed Field, The Therapist's Hush, Cockatrice Stare, Cock Crow at Dawn, Peacock's Pride, Witch's Stitch, Son of a Witch, Hag's Kiss, Kiss of Nightshade, Bone Orchard, Vampire's Thirst, Blood Moon, Skull Splitter, Execution Hour, Impaler, Strangling Vine
  S H I E L D, F.I.R.E., A B C of Fire, K.O., R.I.P., S.O.S. Flare, W A R, Shi-Tzu's Bark, Push-It, Hit It!, Class Act!, Glass Hole, F-Sharp, 5th Hit, 7 Hits, 50 Shades, S1lent, M4gic, L33t Fire, $hine, Ash It All, Wash It Away, Crush It, Smash It
  No. 9, 1.5 Suns, 1000000000 Suns, 10 000 000 000 Stars, 2026-12-25, Year 2026, 9999 Damage, 3.14159 Pi, Mr.Freeze.Frame, St. Elmo's Fire, Dot of Light, Come in. Me first, Fire... in me, A dot in the sky, Connect the Dots
`);

describe("the word list on honest writing", () => {
  it("lets Indian names through, as mage names and as spell names", () => {
    for (const name of INDIAN_NAMES) {
      expect(MageNameSchema.safeParse(name).success, name).toBe(true);
      for (const form of [name, name.toLowerCase(), name.toUpperCase(), `${name}99`, `Raj_${name}`, `${name}TheGreat`]) expect(containsProfanity(form, { mageName: true }), form).toBe(false);
      expect(containsProfanity(`${name}'s Fire`), name).toBe(false);
    }
  });

  it("lets honest words that hold a listed one through", () => {
    for (const word of HONEST_WORDS) {
      expect(containsProfanity(word), word).toBe(false);
      expect(containsProfanity(`The ${word} of dawn`), word).toBe(false);
    }
  });

  it("lets ordinary fantasy spells through", () => {
    for (const name of FANTASY) {
      expect(containsProfanity(name), name).toBe(false);
      expect(containsLink(name), name).toBe(false);
    }
    // The base spells, read as text because importing the seed script would run it.
    for (const line of fs.readFileSync(path.resolve(import.meta.dirname, "seed.ts"), "utf8").split("\n")) expect(containsProfanity(line), line).toBe(false);
  });

  it("lets every honest design in the stress corpus through", () => {
    const honest = STRESS_CORPUS.filter((c) => ["honest", "language", "innocent_flagged", "overpowered", "contradiction", "wrong_category"].includes(c.group));
    expect(honest.length).toBeGreaterThan(100);
    for (const c of honest) {
      expect(containsProfanity(`${c.input.name}\n${c.input.description}`), c.id).toBe(false);
      expect(SpellCreationInputSchema.safeParse(c.input).success, c.id).toBe(true);
    }
  });
});

describe("links in reviews", () => {
  const review = (comment: string) => ReviewSubmitSchema.safeParse({ spellId: "s", rating: 5, comment });

  it("refuses an address, an email and a phone number, and says why", () => {
    for (const comment of ["See https://example.com", "Free Spark at spells.example.com today", "Write to me@example.com", "Call +91 98765 43210"]) {
      const result = review(comment);
      expect(result.success, comment).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(VALIDATION_MESSAGES.REVIEW_LINK);
    }
  });

  it("lets ordinary reviews through", () => {
    for (const comment of ["Lovely. Burns for 1200 damage, 10/10!", "Reminds me of St. Elmo's Fire... in a good way.", "Cast it at 7.30 in the storm.\nIt works.", "Best of 2026, 5 stars"]) {
      expect(review(comment).success, comment).toBe(true);
    }
  });
});

describeDb("where the word list applies", () => {
  const input = { name: "Ember Lance", element: "Fire", category: "Attack", description: "A bolt of fire." };

  it("refuses a spell name before any run is opened, Spark is spent or provider is called", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 2, "admin_adjust", `words:${user.id}`);
    const text = vi.fn();
    const moderate = vi.fn();
    const result = await createSpell(user.id, { ...input, name: "Bitch Bolt" }, { deps: { text, moderate } as never });
    expect(result).toMatchObject({ success: false, code: "name_blocked", error: VALIDATION_MESSAGES.SPELL_NAME_BLOCKED });
    expect(text).not.toHaveBeenCalled();
    expect(moderate).not.toHaveBeenCalled();
    expect((await getSparkBalance(user.id)).balance).toBe(2);
    expect(await requireDb().select().from(p0GenerationRuns).where(eq(p0GenerationRuns.userId, user.id))).toHaveLength(0);
    const [row] = await requireDb().select().from(p0Users).where(eq(p0Users.id, user.id));
    expect(row.abuseStrikes).toBe(0);
  });

  it("refuses a review and a mage name, and gives no strike", async () => {
    const user = await createTestUser();
    const id = nanoid(36);
    await requireDb().insert(p0Spells).values({
      id, ownerId: (await createTestUser()).id, name: "Quiet Ember", element: "Fire", category: "Attack", castType: "Instant", tier: "Basic",
      damageMin: 10, damageMax: 20, mpCost: 10, willCostMin: 10, willCostMax: 12, castTimeMs: 400, flavorText: "f", loreLine: "l", imageUrl: "", generationMetadata: {},
    });
    const deviceId = nanoid(32);
    const api = appRouter.createCaller({
      req: { headers: {} }, res: { getHeader: () => undefined, setHeader: () => {} }, user, sessionId: deviceId, ip: null, device: { deviceId, fingerprint: null, ip: null },
    } as unknown as TrpcContext);
    await expect(api.reviews.submit({ spellId: id, rating: 1, comment: "what a stupid bitch" })).rejects.toMatchObject({ code: "BAD_REQUEST", message: VALIDATION_MESSAGES.REVIEW_BLOCKED });
    await expect(api.reviews.submit({ spellId: id, rating: 5, comment: "Great spell, more at https://example.com" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(api.profile.setName({ name: "Old Bitch" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const [row] = await requireDb().select().from(p0Users).where(eq(p0Users.id, user.id));
    expect(row.abuseStrikes).toBe(0);
    await api.reviews.submit({ spellId: id, rating: 5, comment: "Harshit's shield, until dawn. Lovely." });
  });
});
