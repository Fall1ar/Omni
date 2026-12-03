# Maintainer guide: how to answer

People write to this repository because they want to contribute, and most of them are writing their first pull
request ever. The replies in this file are the ones that worked here. Copy one, change the two or three lines
that are specific to the task, and send it.

The person who wrote to you does not need the whole picture. They need to know three things:

1. that you read them,
2. what happens next,
3. what they should do right now.

## The rules

- Answer within a day, even when the answer is "I need to look at this".
- Thank first, then be concrete. "Thanks - here is what to do" beats "looks good".
- **One task per person at a time.** Nine requests from one account means nine reviews in flight and nobody
  gets feedback.
- Say what happens next, every time. Nobody should have to guess whether their work is wanted.
- Never demand perfection from a first-timer. Say what is required, not what would be nice.
- Write in the language of the person who wrote to you, if it is not English. The code stays in English.

## Templates

### 1. Somebody wants to work on a task

> Thanks for stepping up - the task is yours.
>
> A few things that will save you time:
>
> - <the file where the change goes>
> - <the one trap in this task>
> - The CI runs <the commands>, so keep the code typed and covered.
>
> One thing to know: the task list is a snapshot written on 3 December 2026. If something no longer matches the
> code, write a comment instead of guessing - I will update the task.
>
> Open a pull request when you are done, I review every one. If you get stuck, ask right here; a half-finished
> pull request with a clear description is completely welcome.

### 2. Somebody wants a task, but you want them to start with one

> Thanks for the interest! Let's take them one at a time - that keeps the review queue short, and it means you
> get real feedback on your first pull request instead of several half-finished ones.
>
> Could you start with **#9 - <the smallest task>**? It is the smallest of them: <why it is the easiest one>.
> I have assigned it to you.
>
> The rest stay open. When #9 is merged, come back here and take the next one.
>
> If you would rather work on the one you wrote here (#N - TITLE), say so - I will check that nobody else has
> started it and we can swap.

### 3. The task does not match the code any more

> You are right, and thank you for saying so - that saves a day of work for both of us.
>
> The task was written on 3 December 2026 and the code has moved on since. <I have updated the description>
> (or: <the issue is closed, because this is what solved it>). The current version of the task is:
>
> <the short restatement>
>
> Take it from here, or tell me if the new wording does not fit what you had in mind.

### 4. A pull request needs changes

> Thanks for the pull request - the direction is right, and here is what is missing before it can go in:
>
> 1. <the specific change, with the file>
> 2. <the specific change>
>
> Nothing else is required. Push the fixes to the same branch and the CI re-runs; I merge as soon as it is
> green.
>
> If you disagree with <the point>, say so - you know the code better than I do.

### 5. A pull request is good and goes in

> Merged, thank you. This closes #<number>.
>
> <one sentence about what is possible now that was not possible before>
>
> If you want to keep going, the next open tasks are in [docs/JUNIOR_TASKS.md](JUNIOR_TASKS.md).

### 6. A question

> Short answer: <the answer>.
>
> <why, in one or two sentences>
>
> The relevant code is in <the file>, and <the documentation section> explains the idea behind it.

### 7. Somebody went quiet

> Hi <name> - no rush at all, but I am closing this one so somebody else can take it. The task stays open, so
> feel free to comment again whenever you have time.

### 8. Spam or promotion

Do not reply, delete the comment. If it is worth one line:

> Please keep the comments about the task itself - promotional links are removed.

### 9. Somebody asks for something bigger than a task

> Good idea. That is bigger than a task, so let us not smuggle it into a pull request - I opened an issue for it
> instead (<the link>), and it is on the roadmap for <the version>.
>
> If you want to build it anyway, say so and I will help you shape it. It is your project too.

## Before you merge anything

- Read the whole diff, not only the title.
- The CI is green - both jobs: the Python service and the Rust core.
- The change does what the issue asked, and nothing else.
- No secrets, no unrelated reformatting, no dependency added without saying so.
- New behaviour has a test.
- The pull request says `Closes #N`, so the task closes itself.
- If you changed the code, update the task list in the same pull request.

## Making it faster

- Assign people with the **assignee** field, not with a label. GitHub shows it on the issue and on the pull
  request.
- Use the `stale` label when a task stops matching the code, and fix or close the task from there.
- Use **Saved replies**: GitHub -> your user settings -> Saved replies. Save the four you use most (1, 2, 4
  and 5) and you can paste them in one click.
- A pull request from a fork needs your approval before the workflow runs, so start the checks yourself instead
  of waiting.

## Why it is written this way

The first people who wrote to this repository were told exactly what to do, and the result was good: four
pull requests from outside, all correct, all merged. The templates exist so that the next person gets the same
treatment without you having to write it from scratch at midnight.
