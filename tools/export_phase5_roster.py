"""Reproducible Phase 05 exporter for all 16 OUCH flyers.

Usage: python3 tools/export_phase5_roster.py [--preview]

Routes the four Phase 2 art-standard flyers through build_phase2_heroes.py and
the twelve roster flyers through build_hero_v2_roster.py, then validates and
writes files/phase05/inventory.json and model-costs.md.
"""
import argparse
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHASE2 = ['noah', 'riot-rex', 'captain-catastrophe', 'bonehead']
ROSTER = ['nine-to-five', 'vacation-disaster', 'castaway', 'crash-nurse',
          'dusty-drifter', 'jack-crash', 'viper-vale', 'jungle-jinx',
          'emerald-ace', 'midnight-mercy', 'throttle', 'chrome-reaper']


def run(cmd):
    print('+', ' '.join(cmd), flush=True)
    subprocess.run(cmd, cwd=ROOT, check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', action='store_true', help='save atlas preview PNGs under tmp/phase2 and tmp/phase3')
    args = ap.parse_args()
    py = sys.executable
    extra = [] if args.preview else ['--no-preview']
    run([py, 'tools/build_phase2_heroes.py', '--only', ','.join(PHASE2)] + extra)
    run([py, 'tools/build_hero_v2_roster.py', '--only', ','.join(ROSTER)] + extra)
    run([py, 'tools/phase5_inventory.py'])


if __name__ == '__main__':
    main()
