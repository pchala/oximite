import re, json

txt = open('C:/Doc_my/____oximite/pcb/oximite.net', encoding='utf-8').read()


def tokenize(s):
    return re.findall(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+', s)


def parse(tokens):
    pos = 0

    def node():
        nonlocal pos
        assert tokens[pos] == '('
        pos += 1
        lst = []
        while tokens[pos] != ')':
            if tokens[pos] == '(':
                lst.append(node())
            else:
                t = tokens[pos]
                lst.append(t[1:-1] if t.startswith('"') else t)
                pos += 1
        pos += 1
        return lst

    return node()


tree = parse(tokenize(txt))


def sub(n, name):
    return [c for c in n if isinstance(c, list) and c and c[0] == name]


comps = {}
for c in sub(sub(tree, 'components')[0], 'comp'):
    ref = sub(c, 'ref')[0][1]
    val = sub(c, 'value')[0][1]
    fp = sub(c, 'footprint')[0][1]
    comps[ref] = {'ref': ref, 'value': val, 'footprint': fp}

nets = {}
for n in sub(sub(tree, 'nets')[0], 'net'):
    name = sub(n, 'name')[0][1]
    nodes = []
    for nd in sub(n, 'node'):
        pf = sub(nd, 'pinfunction')
        nodes.append({'ref': sub(nd, 'ref')[0][1], 'pin': sub(nd, 'pin')[0][1],
                      'fn': pf[0][1] if pf else ''})
    nets[name] = nodes

json.dump({'comps': comps, 'nets': nets}, open('C:/Doc_my/____oximite/build_ee/netlist.json', 'w'), indent=1)
print(len(comps), 'comps', len(nets), 'nets', sum(len(v) for v in nets.values()), 'nodes')
