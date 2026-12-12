// SQLite and v1 catalog bundles only store category identifiers on products.
// Preserve those links without assuming anything about the shop's inventory.
export function legacyCategories(products) {
  const categories = new Map();
  for (const product of products) {
    const id = product.category;
    if (!id || categories.has(id)) continue;
    categories.set(id, {
      id,
      name: id,
      image: product.image || '',
      published: true,
      featured: false,
      createdAt: Date.now(),
    });
  }
  return [...categories.values()];
}
