import { z } from "zod";

export const EMOTIONAL_PROFILE_IDS = [
  "explorer_energetic",
  "dreamer_sensitive",
  "strategist_calm",
  "protective_heart",
  "curious_intrepid"
] as const;

export type EmotionalProfileId = (typeof EMOTIONAL_PROFILE_IDS)[number];

export const emotionalProfileSchema = z.enum(EMOTIONAL_PROFILE_IDS);

export const EMOTIONAL_PROFILES = [
  {
    id: "explorer_energetic",
    labels: {
      fr: "Explorateur energique",
      en: "Energetic explorer",
      es: "Explorador energetico",
      de: "Energiegeladener Entdecker"
    }
  },
  {
    id: "dreamer_sensitive",
    labels: {
      fr: "Reveur sensible",
      en: "Sensitive dreamer",
      es: "Sonador sensible",
      de: "Sensibler Traumer"
    }
  },
  {
    id: "strategist_calm",
    labels: {
      fr: "Strategue calme",
      en: "Calm strategist",
      es: "Estratega tranquilo",
      de: "Ruhiger Stratege"
    }
  },
  {
    id: "protective_heart",
    labels: {
      fr: "Coeur protecteur",
      en: "Protective heart",
      es: "Corazon protector",
      de: "Beschutzendes Herz"
    }
  },
  {
    id: "curious_intrepid",
    labels: {
      fr: "Curieux intrepide",
      en: "Curious and intrepid",
      es: "Curioso e intrepido",
      de: "Neugierig und furchtlos"
    }
  }
] as const;
