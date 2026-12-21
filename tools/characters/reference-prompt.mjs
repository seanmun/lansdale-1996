// Pass a character description and outfit. This prints the prompt locally.
import { argv } from "node:process";

const description = argv.slice(2).join(" ").trim();
if (!description) throw new Error("Provide the character, age, likeness and winter outfit.");
console.log(`Produce a single vertical high fidelity realistic 3D game character reference illustration, 1996.
${description}
Expression override for every character, even when the reference photo shows teeth:
A subtle relaxed closed-mouth smile. Upper and lower lips gently touch from corner to corner.
Zero visible teeth, gums, or mouth interior. No parted lips, toothy grin, or protruding incisors.
Keep the natural lip shape and facial proportions.
One character alone, straight-on orthographic full body A pose, symmetrical straight arms diagonally out 45 degrees well separated from hips, relaxed hands fingers together, feet apart clear gap. Entire figure including shoes and hat fills frame with small margins. Natural child proportions, detailed fabric and realistic skin. Plain pure white background, flat neutral studio light. No extra views, props, shadows, labels or interface.`);
