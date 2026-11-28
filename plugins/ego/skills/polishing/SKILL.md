---
name: polishing
description: Execute a supplied UX brief faithfully or create a restrained, testable interface draft.
---

# polishing

## Select mode

- Choose Mode A when the owner supplies a senior UX brief.
- Choose Mode B when the owner asks for an exploratory or lazy-mode draft.
- Ask only when the intended mode cannot be inferred.
- Send decision and question forms to `pick-and-paste`.
- Follow the owner goal and applicable accessibility requirements.
- Keep implementation details out of the user-facing flow unless useful.
- Use neutral language in formal shared materials.
- Use the configured `report_theme` (light paper styling by default) for shared reports and forms.

## Mode A: execute the brief

- Treat the supplied brief as the design contract.
- Follow its hierarchy, interaction, copy, and visual direction.
- Do not impose unsolicited UX overrides.
- Inspect provided references and existing product constraints.
- Raise a concrete conflict when the brief cannot be implemented safely or faithfully.
- Preserve locked decisions; a suggestion is not a decision.
- Implement the requested responsive behavior and states.
- Verify the result against the supplied brief.
- Document any necessary deviation and its cause.

## Mode B: draft deliberately

- Write a premise of at most two lines before designing.
- Define a `:root` token contract for color, type, spacing, and shape.
- Choose one depth strategy and apply it consistently.
- Choose one accent color with sufficient contrast.
- Build a clear hierarchy around the primary task.
- Use restrained decoration that supports the content.
- Avoid speculative controls or features outside the goal.
- Keep text specific, readable, and concise.
- Use existing product conventions when they serve the task.
- Leave room for future evolution without inventing future UI.

## Interaction states

- Design and check default.
- Design and check hover.
- Design and check keyboard focus.
- Design and check active or pressed.
- Design and check disabled.
- Design and check loading.
- Design and check empty.
- Design and check error and recovery.
- Make the relevant states perceivable without relying on color alone.
- Use semantic controls and usable keyboard navigation.

## Verify and hand off

- Check the interface at 390px width as well as its intended larger viewport.
- Check text wrapping, overflow, and touch target usability.
- Verify focus visibility and contrast.
- Exercise the actual primary interaction when the environment allows.
- Compare the delivered result with its mode-specific contract.
- Record meaningful evidence and any untested states.
- Avoid claiming a visual or interaction check that did not occur.
- Route acceptance-criteria proof through `crystallized` when required.
- Record specification changes through `condensed`.
