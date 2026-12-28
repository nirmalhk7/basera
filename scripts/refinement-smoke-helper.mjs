/** Pan actual Leaflet map so each desired parent-relative point reaches the crosshair.
 * The editor is deliberately left visible; clicks on its controls cannot become map points. */
export async function drawRefinementAtCenter(page, map, boundary) {
  for (const [x, y] of [[0.65, 0.72], [0.8, 0.72], [0.8, 0.86]]) {
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    const bounds = await boundary.boundingBox();
    const target = { x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y };
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const start = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.9 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + center.x - target.x, start.y + center.y - target.y, { steps: 5 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Add point at map center' }).click();
  }
}
