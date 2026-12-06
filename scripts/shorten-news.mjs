/**
 * One-off: rewrite the live news articles into the card-deck format
 * (short headline + short body, photos arrays with 0/1/2/3/5 variety).
 * Safe + re-runnable: updates the eight seeded stories by title match;
 * stories created through the composer are left untouched.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const updates = [
  {
    title: "Five Hawks in the National Sky: Comboni Students Among Ethiopia's Top Scorers",
    data: {
      title: "Five Hawks in the National Sky",
      excerpt: "Five Comboni students ranked among Ethiopia's top scorers, honoured in Addis Ababa with laptops and full university scholarships.",
      body: "Five Comboni students ranked among Ethiopia's top scorers, honoured in Addis Ababa with laptops and full university scholarships.",
      coverPhoto: "/school/gallery-44.jpg",
      photos: JSON.stringify(["/school/gallery-49.jpg", "/school/gallery-52.jpg", "/school/gallery-50.jpg", "/school/gallery-53.jpg"]),
    },
  },
  {
    title: "Top 20 in the Nation: Ministry of Education Honours Comboni",
    data: {
      title: "Top 20 in the Nation",
      excerpt: "The Ministry of Education named Comboni among Ethiopia's top twenty secondary schools.",
      body: "The Ministry of Education named Comboni among Ethiopia's top twenty secondary schools.",
      coverPhoto: "",
      photos: null,
    },
  },
  {
    title: "169 Pass, Eight Above 500: The Class That Raised the Bar",
    data: {
      title: "169 Pass, Eight Above 500",
      excerpt: "The latest ESSLCE results: 169 passes and eight scores above 500 — placement into the top programmes.",
      body: "The latest ESSLCE results: 169 passes and eight scores above 500 — placement into the top programmes.",
      coverPhoto: "/school/gallery-52.jpg",
      photos: null,
    },
  },
  {
    title: "Science Club Takes Two Commendations at Regional Fair",
    data: {
      title: "Science Club Takes Two Commendations",
      excerpt: "A water filtration prototype and a solar dehydrator study earned regional commendation at Hawassa.",
      body: "A water filtration prototype and a solar dehydrator study earned regional commendation at Hawassa.",
      coverPhoto: "/school/gallery-7.jpg",
      photos: JSON.stringify(["/school/gallery-8.jpg"]),
    },
  },
  {
    title: "The Feast of St. Daniel Comboni: One Community, One Table",
    data: {
      title: "The Feast of St. Daniel Comboni",
      excerpt: "One community, one table — Mass, exhibitions and the parents' lunch on the main lawn.",
      body: "One community, one table — Mass, exhibitions and the parents' lunch on the main lawn.",
      coverPhoto: "/school/gallery-39.jpg",
      photos: JSON.stringify(["/school/gallery-40.jpg", "/school/gallery-41.jpg"]),
    },
  },
  {
    title: "New Laboratory Equipment Commissioned for the Sciences",
    data: {
      title: "New Laboratory Equipment Commissioned",
      excerpt: "New equipment across the three science labs — practical work for every student, every week.",
      body: "New equipment across the three science labs — practical work for every student, every week.",
      coverPhoto: "/school/gallery-3.jpg",
      photos: JSON.stringify(["/school/gallery-4.jpg"]),
    },
  },
  {
    title: "Choir Records Festival Album in the Chapel",
    data: {
      title: "Choir Records Festival Album",
      excerpt: "The school choir spent a weekend in the chapel recording liturgical and Sidama songs.",
      body: "The school choir spent a weekend in the chapel recording liturgical and Sidama songs.",
      coverPhoto: "/school/gallery-47.jpg",
      photos: null,
    },
  },
  {
    title: "Admissions: Entrance Examination Announced for Grade 9",
    data: {
      title: "Grade 9 Entrance Examination Announced",
      excerpt: "English and Mathematics this August — very few seats in the Natural Science stream.",
      body: "English and Mathematics this August — very few seats in the Natural Science stream.",
      coverPhoto: "",
      photos: null,
    },
  },
];

async function main() {
  let touched = 0;
  for (const u of updates) {
    const existing = await db.newsArticle.findFirst({ where: { title: u.title } });
    if (!existing) { console.log(`· skipped (already migrated or absent): ${u.data.title}`); continue; }
    await db.newsArticle.update({ where: { id: existing.id }, data: u.data });
    touched++;
    console.log(`✓ shortened: ${u.data.title}`);
  }
  const total = await db.newsArticle.count();
  console.log(`\n${touched} stories shortened · ${total} total articles in the database`);
}

main().finally(() => db.$disconnect());
