import { dndD20Expression, dndEditionForPackage, type DndD20Context } from '@nri/contracts/dnd';
import type { RuleAction, RulesetDefinition } from '@nri/contracts/rules';
import { RulesFault } from './packages.js';

// Keep the published definition and its digest fixed. Only the selected Test's
// dice pool changes for this execution. Replay uses the recorded circumstances.
export function withDndD20(definition: RulesetDefinition, actionId: string, context?: DndD20Context): RulesetDefinition {
  if (!context) return definition;
  const action = definition.actions.find((entry) => entry.id === actionId);
  const [die, bonus, extra] = action?.check.op === 'add' ? action.check.args : [];
  if (!dndEditionForPackage(definition) || !action || die?.op !== 'dice' ||
      die.sides !== 20 || die.count !== 1 || !bonus || extra) {
    throw new RulesFault(422, 'INVALID_D20_CONTEXT');
  }
  if (context.advantage === context.disadvantage) return definition;
  const adjusted: RuleAction = { ...action, check: { op: 'add', args: [dndD20Expression(context), bonus] } };
  return { ...definition, actions: definition.actions.map((entry) => entry === action ? adjusted : entry) };
}
