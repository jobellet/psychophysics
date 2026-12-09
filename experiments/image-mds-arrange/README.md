# Arrange images by similarity

Drag-and-drop board: the good duck/rabbit bistable images (45° diamond view) start at their 2-D MDS positions computed from
CLIP + DINOv2 similarity (`layout_<set>.json`: seed, x, y in [0, 1]); the rater moves them so that similar illusions are close.
Final coordinates are saved to Google Drive (`arrange_<participant>_<stamp>.csv`: seed, start x0/y0, final x/y, moved, n_moves)
and kept in localStorage (resumable). Options: `?set=<name>` (default `good_duck_rabbit`), `?init=random` (random start instead of
MDS, to avoid anchoring), `?participant=<id>`. Thumbnails come from `../image-quality-rating/stimuli256/`.
