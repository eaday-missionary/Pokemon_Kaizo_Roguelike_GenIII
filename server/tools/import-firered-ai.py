"""Import FireRed's AI scripts and trainer flags without a ROM dependency.

Usage: python server/tools/import-firered-ai.py pokefirered-reference
"""
import hashlib
import json
from pathlib import Path
import re
import sys

root = Path(sys.argv[1])
definitions = {}
for file in (root / 'include/constants').glob('*.h'):
    for name, expression in re.findall(r'^#define[ \t]+(\w+)[ \t]+([^\n]+)', file.read_text(encoding='utf-8'), re.M):
        definitions[name] = expression.split('//')[0].strip()
constants = {}

def number(expression):
    expression = re.sub(r'/\*.*?\*/', '', expression).strip()
    expression = re.sub(r'\b(0x[\da-fA-F]+|\d+)[uUlL]+\b', r'\1', expression)
    def resolve(match):
        name = match[0]
        if name not in constants:
            constants[name] = number(definitions[name])
        return str(constants[name])
    expression = re.sub(r'\b[A-Za-z_]\w*\b', resolve, expression)
    if not re.fullmatch(r'[\d\s()+\-*/|&~<>xabcdefABCDEF]+', expression):
        raise ValueError(expression)
    return int(eval(expression, {'__builtins__': {}}, {}))

code, labels, roots = [], {}, []
in_table = False
for raw in (root / 'data/battle_ai_scripts.s').read_text(encoding='utf-8').splitlines():
    line = raw.split('@')[0].strip()
    if not line or line.startswith('#'):
        continue
    if line.endswith(':'):
        label = line.rstrip(':')
        labels[label] = len(code)
        in_table = label == 'gBattleAI_ScriptsTable'
    elif line.startswith('.4byte') and in_table:
        roots.append(line.split()[1])
    elif not line.startswith('.') or line.startswith(('.byte', '.2byte')):
        op, *rest = line.split(None, 1)
        args = [a.strip() for a in rest[0].split(',')] if rest else []
        code.append([op, args])
for instruction in code:
    instruction[1] = [labels[a] if a in labels else number(a) for a in instruction[1]]

moves = {}
for name, block in re.findall(r'\[MOVE_(\w+)\]\s*=\s*\{(.*?)\n\s*\}', (root / 'src/data/battle_moves.h').read_text(encoding='utf-8'), re.S):
    fields = dict(re.findall(r'\.(\w+)\s*=\s*([^,\n]+)', block))
    moves[number('MOVE_' + name)] = {k: number(fields[k]) for k in ['effect', 'power', 'type', 'accuracy', 'priority']}

items = {}
for item in json.loads((root / 'src/data/items.json').read_text(encoding='utf-8'))['items']:
    items[item['itemId'][5:].lower().replace('_', '')] = number(str(item['holdEffect']))

trainers = {}
for name, block in re.findall(r'\[(TRAINER_\w+)\]\s*=\s*\{(.*?)\n    \}', (root / 'src/data/trainers.h').read_text(encoding='utf-8'), re.S):
    flags = re.search(r'\.aiFlags\s*=\s*([^,]+)', block)
    trainer_name = re.search(r'\.trainerName\s*=\s*_\("([^"]+)"\)', block)
    party = re.search(r'\.party\s*=\s*\w+\((\w+)\)', block)
    if flags:
        trainers[name] = {'flags': number(flags[1]), 'name': trainer_name[1] if trainer_name else '', 'party': party[1] if party else ''}

# Include state constants referenced by the interpreter as well as the scripts.
for name in definitions:
    if name.startswith(('STATUS1_', 'STATUS2_', 'STATUS3_', 'SIDE_STATUS_', 'STAT_', 'TYPE_', 'ABILITY_', 'HOLD_EFFECT_', 'EFFECT_', 'AI_')):
        try:
            number(name)
        except (KeyError, ValueError, SyntaxError, TypeError):
            pass
files = ['data/battle_ai_scripts.s', 'src/battle_ai_script_commands.c', 'src/data/trainers.h', 'src/data/battle_moves.h']
result = {'source': 'pret/pokefirered', 'sha256': {f: hashlib.sha256((root / f).read_bytes()).hexdigest() for f in files},
          'roots': [labels[r] for r in roots], 'code': code, 'constants': constants, 'moves': moves, 'items': items, 'trainers': trainers}
destination = Path(__file__).resolve().parents[1] / 'local-data/firered-ai.json'
destination.write_text(json.dumps(result, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'Imported {len(code)} AI instructions, {len(trainers)} trainer flags, {len(moves)} moves.')
