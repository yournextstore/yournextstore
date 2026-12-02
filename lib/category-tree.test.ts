import { expect, test } from "bun:test";
import { type CategoryNode, categoryTrail, subcategoriesOf } from "@/lib/category-tree";

const node = (id: string, parentId: string | null, extra: Partial<CategoryNode> = {}): CategoryNode => ({
	id,
	name: id.toUpperCase(),
	path: id,
	parentId,
	image: null,
	hidden: false,
	...extra,
});

// furniture > beds > [size] > 160x200, 180x200; beds > upholstered; furniture > sofas; [archive] has no children
const TREE = [
	node("furniture", null),
	node("beds", "furniture"),
	node("upholstered", "beds"),
	node("size", "beds", { hidden: true }),
	node("160x200", "size"),
	node("180x200", "size"),
	node("archive", "beds", { hidden: true }),
	node("sofas", "furniture"),
];
const ids = (categories: CategoryNode[]) => categories.map((category) => category.id);

test("the trail lists every category above, from the top down to the category itself", () => {
	expect(ids(categoryTrail(TREE, "160x200"))).toEqual(["furniture", "beds", "size", "160x200"]);
	expect(ids(categoryTrail(TREE, "furniture"))).toEqual(["furniture"]);
});

test("the trail of a category the list does not know is empty, and a loop in the data ends", () => {
	expect(categoryTrail(TREE, "missing")).toEqual([]);
	const loop = [node("a", "b"), node("b", "a")];
	expect(categoryTrail(loop, "a").length).toBeLessThanOrEqual(20);
});

test("subcategories keep the store's order", () => {
	expect(ids(subcategoriesOf(TREE, "furniture").categories)).toEqual(["beds", "sofas"]);
	expect(subcategoriesOf(TREE, "furniture").groups).toEqual([]);
});

test("a hidden subcategory with categories below it becomes a heading over them", () => {
	const { categories, groups } = subcategoriesOf(TREE, "beds");
	expect(ids(categories)).toEqual(["upholstered", "archive"]);
	expect(groups.map((group) => [group.heading.id, ids(group.categories)])).toEqual([
		["size", ["160x200", "180x200"]],
	]);
});

test("a category with nothing below it has no subcategories", () => {
	expect(subcategoriesOf(TREE, "sofas")).toEqual({ categories: [], groups: [] });
});
