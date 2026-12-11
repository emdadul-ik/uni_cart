const files = import.meta.glob("../assets/images/*.{png,jpg,jpeg,webp,svg}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const image = (name: string): string | undefined => {
  const key = Object.keys(files).find((f) => (f.split("/").pop() || "").replace(/\.[^.]+$/, "") === name);
  return key ? files[key] : undefined;
};
