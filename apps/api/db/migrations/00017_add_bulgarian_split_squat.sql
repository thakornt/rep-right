-- +goose Up
-- The Bulgarian split squat with a dumbbell in each hand, which also has a 3D form page (owner,
-- 2026-12-01). The front leg does the work; the back foot rests on a bench, which is not listed as
-- equipment (migration 00011).
INSERT INTO exercises (slug, name_th, name_en, category, is_lower_body, muscles, equipment) VALUES
    ('bulgarian-split-squat', 'บัลแกเรียนสปลิตสควอท', 'Bulgarian Split Squat', 'legs', true,
     ARRAY['quads', 'glutes'], ARRAY['dumbbell']);

-- +goose Down
-- Fails if this exercise has been logged (sets reference it).
DELETE FROM exercises WHERE slug = 'bulgarian-split-squat';
