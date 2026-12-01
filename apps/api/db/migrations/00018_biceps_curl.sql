-- +goose Up
-- The dumbbell curl becomes the biceps curl, as the owner asked (2026-12-01): done with a barbell or
-- with dumbbells, both arms together or alternating. The row stays, so its id and the sets logged
-- on it keep; which tool or way a set used is not stored.
UPDATE exercises
SET slug = 'biceps-curl', name_th = 'ไบเซ็ปเคิร์ล', name_en = 'Biceps Curl', equipment = ARRAY['barbell', 'dumbbell']
WHERE slug = 'dumbbell-curl';

-- +goose Down
UPDATE exercises
SET slug = 'dumbbell-curl', name_th = 'ดัมเบลเคิร์ล', name_en = 'Dumbbell Curl', equipment = ARRAY['dumbbell']
WHERE slug = 'biceps-curl';
