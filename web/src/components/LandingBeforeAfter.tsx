import { sampleRecipe } from "../sample/recipe";

/**
 * The same recipe twice: on a made-up recipe blog, and as ForkStack shows it.
 * Static markup. The blog is invented and is not modelled on any real site.
 */

const amount = (i: { quantity: string; measurement_type: string }) =>
  [i.quantity, i.measurement_type].filter(Boolean).join(" ");

export default function LandingBeforeAfter() {
  const r = sampleRecipe;
  return (
    <section className="pt-14 sm:pt-16" aria-labelledby="before-after-heading">
      <h2
        id="before-after-heading"
        className="font-serif text-[28px] font-semibold text-primary sm:text-[36px]"
      >
        The recipe, without the page around it
      </h2>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <p className="eyebrow">A recipe blog</p>
          <div
            data-testid="blog-column"
            className="relative mt-2 max-h-[420px] overflow-hidden rounded-card border border-line bg-card lg:max-h-[640px]"
          >
            <BlogPage />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-card to-transparent"
            />
          </div>
        </div>

        <div>
          <p className="eyebrow">The same recipe in ForkStack</p>
          <article
            data-testid="forkstack-column"
            className="mt-2 rounded-card border border-line bg-card p-5 sm:p-6"
          >
            <h3 className="font-serif text-[26px] font-semibold leading-tight text-primary">
              {r.title}
            </h3>
            <p className="meta mt-1.5">{r.ingredients.length} ingredients</p>

            <div className="mt-5 grid gap-6 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <div>
                <p className="eyebrow">Ingredients · {r.ingredients.length}</p>
                <ul className="mt-2 space-y-1.5 text-[14px] text-textgray">
                  {r.ingredients.map((i) => (
                    <li key={i.name}>
                      <b className="font-semibold text-primary">{amount(i)}</b>{" "}
                      {i.name}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="eyebrow">Method</p>
                <ol className="mt-2 space-y-3">
                  {r.instructions.map((s) => (
                    <li key={s.step_number} className="flex gap-2.5">
                      <span className="flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-full bg-terracotta-tint text-[12px] font-semibold text-terracotta">
                        {s.step_number}
                      </span>
                      <span className="text-[14px] leading-[1.55] text-textgray">
                        {s.text}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

function AdSlot() {
  return (
    <div className="mt-5 flex h-[110px] items-center justify-center rounded bg-[#E4E2DE] font-sans text-[12px] font-semibold uppercase tracking-[0.1em] text-[#5f5f5f]">
      Advertisement
    </div>
  );
}

/** A believable recipe-blog page: long introduction, ads, a sign-up box, the recipe last. */
function BlogPage() {
  const r = sampleRecipe;
  return (
    <div className="px-5 py-6 font-serif text-[#3b3b3b] sm:px-7">
      <p className="font-sans text-[11px] font-bold uppercase tracking-[0.1em] text-muted-2">
        Our Kitchen Table
      </p>
      <h3 className="mt-2 text-[28px] font-semibold leading-tight text-primary">
        The Soft Dinner Rolls My Whole Family Asks For Every Sunday
      </h3>
      <p className="mt-1 font-sans text-[12px] text-muted">
        Posted in Bread · 14 comments
      </p>
      <span className="mt-3 inline-block rounded bg-[#3b3b3b] px-3 py-1.5 font-sans text-[12px] font-semibold text-white">
        Jump to recipe
      </span>

      <p className="mt-5 text-[15px] leading-[1.7]">
        Every year when the first cold morning arrives, I find myself standing
        in the kitchen in my oldest sweater, thinking about my grandmother&apos;s
        house. On Sundays the whole place smelled of warm bread, and a basket
        of rolls sat on the table before anyone else was awake. She never wrote
        anything down, so I have spent a lot of weekends trying to get close to
        the rolls she made.
      </p>
      <p className="mt-3 text-[15px] leading-[1.7]">
        These are not those rolls. But they came out of those years of trying,
        and somewhere along the way they became ours. If you have been reading
        this blog for a while, you know that the first cold weeks of the
        year are the ones I look forward to most.
      </p>

      <AdSlot />

      <p className="mt-5 text-[15px] leading-[1.7]">
        A few notes before we start. Yeast dough is more patient than people
        think. It rises on its own schedule, and a cool kitchen only means a
        longer wait. I keep a jar of yeast in the refrigerator all winter and a
        wooden spoon that is older than my oldest child.
      </p>

      <div className="mt-5 rounded border border-[#D9D5CE] bg-[#F4F2EE] p-4 font-sans">
        <p className="text-[14px] font-semibold text-primary">
          Get new recipes in your inbox
        </p>
        <p className="mt-1 text-[12px] text-muted">
          Join the Our Kitchen Table newsletter.
        </p>
        <div className="mt-2.5 flex gap-2">
          <span className="flex h-8 flex-1 items-center rounded border border-[#D9D5CE] bg-white px-2 text-[12px] text-placeholder">
            Your email address
          </span>
          <span className="flex h-8 items-center rounded bg-[#3b3b3b] px-3 text-[12px] font-semibold text-white">
            Subscribe
          </span>
        </div>
      </div>

      <h4 className="mt-6 text-[19px] font-semibold text-primary">
        Why these rolls work
      </h4>
      <p className="mt-2 text-[15px] leading-[1.7]">
        The butter goes into the warm milk so it melts before the yeast
        arrives. Folding each round over on itself is what gives the rolls
        their shape, and it is not optional.
      </p>

      <AdSlot />

      <div className="mt-6 rounded border border-[#D9D5CE] p-4">
        <h4 className="text-[21px] font-semibold text-primary">{r.title}</h4>
        <p className="mt-1 font-sans text-[12px] text-muted">
          {r.ingredients.length} ingredients
        </p>
        <p className="mt-3 font-sans text-[11px] font-bold uppercase tracking-[0.1em] text-muted-2">
          Ingredients
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px]">
          {r.ingredients.map((i) => (
            <li key={i.name}>
              {amount(i)} {i.name}
            </li>
          ))}
        </ul>
        <p className="mt-4 font-sans text-[11px] font-bold uppercase tracking-[0.1em] text-muted-2">
          Instructions
        </p>
        <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-[14px]">
          {r.instructions.map((s) => (
            <li key={s.step_number}>{s.text}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
