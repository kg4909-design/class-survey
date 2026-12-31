# 모든 시험을 차례로 실행한다. 하나라도 실패하면 마지막에 알려 준다
import os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
bad = []
for name in ['test_year.py', 'test_month.py', 'test_mix.py', 'test_grow.py', 'test_book.py', 'test_fb.py']:
    print('==', name, flush=True)
    if subprocess.call([sys.executable, os.path.join(here, name)]) != 0:
        bad.append(name)
print('\n모두 통과' if not bad else '\n실패: ' + ', '.join(bad))
sys.exit(1 if bad else 0)
