// supabase-daten.js – Adresse deines Supabase-Projekts.
//
// Beide Werte dürfen öffentlich sein: Der "publishable key" sagt nur, um welches Projekt es geht.
// Geschützt sind deine Daten durch den Login und die Regeln in supabase/einrichtung.sql.
//
// NIEMALS hier eintragen: den "secret key" (oder "service_role key") und das Datenbank-Passwort!

// import.meta.env = Werte aus der Datei .env.local, nur zum Testen auf dem Mac
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || '';
