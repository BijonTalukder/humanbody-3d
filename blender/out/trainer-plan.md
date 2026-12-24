# Trainer's plan: what keeps a person training

Written from the coach's side. The body is the app's strength: every idea below uses a tap on the body or
colours it, so the model stays the main screen. Data comes from `src/muscles.js` (tiers, cues, start and
next exercise) and the exercise list. Sizes: small = a day or two, medium = about a week, large = more.

**Build first: 1, 2 and 3.** They need no account and no new data, and together they give a person
a reason to open the app (1), something to do once in (2), and a way to see what they did (3).

| # | Idea | Why it works | Size |
|---|------|--------------|------|
| **1** | **Muscle of the day.** On opening, one muscle glows on the body with its plain name, one function line and its start exercise. Rotate through the tier A entries so that a full week covers push, pull, legs and core. | A person who does not know what to train today gets an answer in one glance, and learns one muscle at a time. | small |
| **2** | **Start here, then harder.** Under each tapped muscle show three steps: the `start` exercise, the `next` one, then the rest of the list by level. Mark a step done with one tap. | Beginners quit when the list is 40 exercises long. A first step and a visible next step feel doable. | small |
| **3** | **Weekly body map.** Each exercise marked done colours its muscles on the 3D body (strong for the target, faint for helpers, using `weightsFor`). The colour fades over seven days. | People see at once what they trained and what they skipped. The grey areas are the plan for next time. | medium |
| 4 | **Train the other side.** After a muscle is tapped, offer its opposite with one tap: biceps and triceps, chest and middle back, quads and hamstrings, abs and lower back, front and rear deltoid. | Coaches pair opposing muscles so that no side gets left behind. It also gives a natural next tap. | small |
| 5 | **One cue per set.** In the exercise view, show the muscle's single form cue in large type and nothing else while the set runs. | One thing to think about is what a coach gives between sets. More than one is ignored. | small |
| 6 | **Ready-made sessions from a tap.** "20 minutes, Home, chest": the app picks 4 or 5 exercises for the tapped group (start exercise first, then one per part: upper, mid, lower) with sets and rest timer. | Removes planning. Most people will train if the session is already written. | medium |
| 7 | **Home or Gym is remembered, and thin lists say so.** Keep the last place chosen. Where a muscle has no Home exercises of its own, the note from `exercisesFor` says so and the group's exercises follow. | Nobody hits an empty list, and nobody is shown a machine they do not have. | small |
| 8 | **Streak by weeks, not days.** Count weeks in which at least three sessions were logged. A missed day costs nothing. | Daily streaks punish rest days, and rest days are part of training. Weekly counts are kinder and last longer. | small |
| 9 | **Learn the body.** A quick quiz on the model: "tap the muscle that straightens the knee". Uses the `does` lines. Five questions, about one minute. | Something to do on a rest day, and people who can name a muscle are more likely to train it on purpose. | medium |
| 10 | **See the muscle work.** While the 3D figure demonstrates an exercise, fade the skin and glow the working muscles in time with the movement. | This is the one thing a video cannot do. It makes the form cue visible. | large |

## Notes for whoever builds these

- Idea 1 needs a fixed order, not a random pick, so two days in a row never land on the same body area.
  Suggested week: chest, lats, quads, shoulders, hamstrings, abs, arms.
- Idea 2: `start` and `next` are per place (`home`, `gym`) and are missing where the list has nothing
  suitable (for example no Home exercise aimed at the biceps). Show the step only when it exists.
- Idea 3: "done" should be stored on the device first (localStorage). No account is needed for a first version.
- Idea 4 pairs, as group ids: biceps–triceps, chest–midback, quads–hamstrings, abs–lowerback,
  abductors–adductors, and within shoulders front–rear.
- Wording everywhere: describe what a muscle does and how an exercise is done. No promises about results,
  and nothing about pain or injury; that is for a doctor or physiotherapist, not for this app.
