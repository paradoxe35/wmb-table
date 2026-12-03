"""Unit tests of the layer builder's pure parts (no PDF, no network).

Run: python3 -I -m unittest discover -s scripts/books-pdf-layer/tests
"""
import io
import os
import sqlite3
import sys
import types
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
# The PDF reader is not needed here; a stand-in lets the modules import where PyMuPDF is not installed.
sys.modules.setdefault('pymupdf', types.ModuleType('pymupdf'))

import building_stones  # noqa: E402
import church_ages  # noqa: E402
import layer_db  # noqa: E402
import pdf_extract  # noqa: E402
import quality  # noqa: E402
import sources  # noqa: E402
from align import Alignment, align  # noqa: E402
from marks import heading_moves, page_marks, page_tops, paragraph_numbers  # noqa: E402
from text_tokens import mask_citations, token_spans, tokens  # noqa: E402
from validate import validate  # noqa: E402


def row(line_index, text, kind=0):
    return dict(line_index=line_index, content_kind=kind, text=text)


def para(*lines, page='1', pno=0, parnum=None):
    return dict(pno=pno, page=page, parnum=parnum, big=False, centered=False, allbold=False,
                lines=[dict(pno=pno, page=page, text=t) for t in lines])


class TokensTest(unittest.TestCase):
    def test_folds_case_accents_apostrophes_and_hyphens(self):
        self.assertEqual(tokens("L'Église du Saint-Esprit"), ['leglise', 'du', 'saintesprit'])

    def test_ligatures_and_dashes(self):
        self.assertEqual(tokens('cœur—Æon…fin'), ['coeur', 'aeon', 'fin'])

    def test_unspaced_scripts_give_one_token_per_character(self):
        self.assertEqual(tokens('耶稣基督'), ['耶', '稣', '基', '督'])

    def test_spans_point_into_the_raw_text(self):
        raw = '^Revelation^ *I John*'
        self.assertEqual([(t, raw[s:e]) for t, s, e in token_spans(raw)], [('revelation', 'Revelation'), ('i', 'I'), ('john', 'John')])

    def test_cjk_spans_are_per_character(self):
        self.assertEqual(token_spans('他说：神'), [('他', 0, 1), ('说', 1, 2), ('神', 3, 4)])

    def test_mask_citations_keeps_offsets(self):
        raw = 'he said. ~[The Token - 63-0901M]~ Amen'
        masked = mask_citations(raw)
        self.assertEqual(len(masked), len(raw))
        self.assertEqual(masked.index('Amen'), raw.index('Amen'))
        self.assertNotIn('Token', masked)


class AlignTest(unittest.TestCase):
    def test_aligns_identical_and_skips_extra_words(self):
        self.assertEqual(align(['a', 'b', 'c', 'd'], ['a', 'x', 'b', 'c', 'd']), [0, 2, 3, 4])

    def test_long_streams_use_unique_anchors(self):
        a = [f'w{i}' for i in range(3000)]
        b = a[:1500] + ['extra'] + a[1500:]
        result = align(a, b)
        self.assertEqual(result[1499], 1499)
        self.assertEqual(result[1500], 1501)


class PageMarksTest(unittest.TestCase):
    def test_page_change_inside_a_line_and_at_a_line_start(self):
        lines = [row(1, 'One two three four five six'), row(2, 'Seven eight nine')]
        paras = [para('One two three', page='10', pno=0), para('four five six', page='11', pno=1), para('Seven eight nine', page='12', pno=2)]
        al = Alignment(lines, paras)
        marks, backwards = page_marks(al, [0, 1], page_tops(al))
        self.assertEqual(backwards, 0)
        self.assertEqual([(m['li'], m['char'], m['page'], m['drift']) for m in marks],
                         [(0, 0, '10', 0), (0, 14, '11', 0), (1, 0, '12', 0)])

    def test_mark_steps_back_over_an_opening_quote(self):
        lines = [row(1, 'He said, “Come up hither.”')]
        al = Alignment(lines, [para('He said,', page='4'), para('“Come up hither.”', page='5', pno=1)])
        marks, _ = page_marks(al, [0], page_tops(al))
        self.assertEqual(marks[1]['char'], lines[0]['text'].index('“'))

    def test_words_the_pack_lacks_at_the_page_top_keep_the_mark_exact(self):
        lines = [row(1, 'alpha beta gamma delta')]
        al = Alignment(lines, [para('alpha beta', page='1'), para('CHAPTER TWO gamma delta', page='2', pno=1)])
        marks, _ = page_marks(al, [0], page_tops(al))
        self.assertEqual((marks[1]['char'], marks[1]['drift']), (lines[0]['text'].index('gamma'), 0))

    def test_different_words_of_unequal_length_at_a_page_break_are_not_exact(self):
        lines = [row(1, 'alpha beta qq rr ss gamma')]
        al = Alignment(lines, [para('alpha beta xx', page='1'), para('yy gamma', page='2', pno=1)])
        marks, _ = page_marks(al, [0], page_tops(al))
        self.assertEqual(marks[1]['drift'], 3)

    def test_substituted_words_of_equal_length_are_placed_word_by_word(self):
        lines = [row(1, 'alpha beta colour neighbour gamma')]
        al = Alignment(lines, [para('alpha beta color', page='1'), para('neighbor gamma', page='2', pno=1)])
        marks, _ = page_marks(al, [0], page_tops(al))
        self.assertEqual((marks[1]['char'], marks[1]['drift']), (lines[0]['text'].index('neighbour'), 0))


class HeadingAndParagraphTest(unittest.TestCase):
    def test_heading_printed_one_paragraph_earlier_is_moved(self):
        first, second, third = 'May God begin by His Spirit.', 'Now do not let anyone be misled.', 'For the blood was shed for sin.'
        lines = [row(1, first), row(2, second), row(3, 'LOOSED FROM SIN', kind=1), row(4, third)]
        paras = [para(first), para('LOOSED FROM SIN'), para(second), para(third)]
        al = Alignment(lines, paras)
        self.assertEqual(heading_moves(al, [0, 1, 2, 3]), {2: 1})

    def test_title_and_its_reference_heading_both_move_before_the_text(self):
        # Church Ages ch. 3: the pack puts both headings two paragraphs before where the PDF prints them.
        first, second, third, verse = ('Now then, I think there is more.', 'Romans eleven, For I would not.',
                                       'These seven churches located in Asia.', 'Unto the angel of the church write.')
        lines = [row(1, first), row(2, 'THE MESSAGE TO THE CHURCH', kind=1), row(3, '^Revelation 2:1-7^', kind=1),
                 row(4, second), row(5, third), row(6, verse)]
        paras = [para(first), para(second), para(third), para('THE MESSAGE TO THE CHURCH'),
                 para('Revelation 2:1-7'), para(verse)]
        al = Alignment(lines, paras)
        self.assertEqual(heading_moves(al, [0, 1, 2, 3, 4, 5]), {1: 5, 2: 5})

    def test_heading_in_place_is_not_moved(self):
        lines = [row(1, 'First words.'), row(2, 'SECTION', kind=1), row(3, 'Second words.')]
        al = Alignment(lines, [para('First words.'), para('SECTION'), para('Second words.')])
        self.assertEqual(heading_moves(al, [0, 1, 2]), {})

    def test_heading_text_not_in_the_pdf_is_left_alone(self):
        lines = [row(1, 'First words.'), row(2, 'ELSEWHERE', kind=1), row(3, 'Second words.')]
        al = Alignment(lines, [para('First words.'), para('Second words.')])
        self.assertEqual(heading_moves(al, [0, 1, 2]), {})

    def test_paragraph_numbers_on_exact_starts(self):
        lines = [row(1, 'Jesús le dijo: Yo soy.'), row(2, 'Y otra vez dijo.')]
        al = Alignment(lines, [para('Jesús le dijo: Yo soy.', parnum=87), para('Y otra vez dijo.', parnum=88)])
        self.assertEqual(paragraph_numbers(al, [0, 1]), [dict(li=0, char=0, n=87), dict(li=1, char=0, n=88)])

    def test_page_marks_trusted(self):
        first = dict(first=True, drift=0)
        exact = [dict(first=False, drift=0)] * 30
        self.assertTrue(quality.page_marks_trusted([first] + exact, 0))
        self.assertTrue(quality.page_marks_trusted([first] + exact + [dict(first=False, drift=3)], 0))
        self.assertFalse(quality.page_marks_trusted([first] + exact + [dict(first=False, drift=4)], 0))
        self.assertFalse(quality.page_marks_trusted([first] + exact, 1))
        self.assertFalse(quality.page_marks_trusted([first] + exact[:5] + [dict(first=False, drift=1)], 0))

    def test_folio_offset(self):
        self.assertEqual(church_ages.folio_offset([None, None, 3, 4, 5, 9]), (1, 0.75))
        self.assertEqual(church_ages.folio_offset([None, None]), (None, 0.0))


class StonesTest(unittest.TestCase):
    def test_parse_reference(self):
        self.assertEqual(building_stones.parse_reference('“The Seventh Seal” (63-0324E), par. 23'),
                         dict(title='The Seventh Seal', date='63-0324E', location='par. 23'))
        self.assertEqual(building_stones.parse_reference('Church Age Book pg. 43-45'), dict(title=None, date=None, location=None))

    def test_label_number(self):
        self.assertEqual([building_stones.label_number(x) for x in ('38A', '132', '', None)], [38, 132, None, None])

    def test_stone_page_offset_needs_agreeing_folios(self):
        self.assertEqual(building_stones.stone_page_offset(dict(pages=4, folios={1: 2, 2: 3, 3: 4})), 1)
        self.assertIsNone(building_stones.stone_page_offset(dict(pages=4, folios={})))
        self.assertIsNone(building_stones.stone_page_offset(dict(pages=1, folios={0: 1})))
        self.assertIsNone(building_stones.stone_page_offset(dict(pages=6, folios={1: 2, 2: 9, 3: 7})))

    def test_references_must_count_from_one(self):
        good = dict(refs=[dict(n=1, text='“Token” (63-0901M), par. 1'), dict(n=2, text='“Desperation” (63-0901E), par. 9')])
        self.assertEqual([r['date'] for r in building_stones._references(good)[0]], ['63-0901M', '63-0901E'])
        self.assertEqual(building_stones._references(dict(refs=[dict(n=2, text='x')])), ([], 0))

    def test_reference_that_prints_no_text_is_left_out(self):
        refs, empty = building_stones._references(dict(refs=[dict(n=1, text='“A” (63-0901M)'), dict(n=2, text=''), dict(n=3, text=' . ')]))
        self.assertEqual(([r['n'] for r in refs], empty), ([1], 2))

    def test_footnote_takes_the_citation_it_stands_for(self):
        lines = [row(1, 'apply the Token. ~[The Token - 63-0901M]~ Then')]
        al = Alignment(lines, [para('apply the Token. [1] Then')])
        refs = [dict(n=1, date='63-0901M')]
        self.assertEqual(building_stones.footnotes(al, refs), [dict(li=0, char=17, n=1, cite_ordinal=0)])

    def test_footnote_without_citation_sits_after_the_word_and_its_period(self):
        lines = [row(1, 'a spiritual meaning. And more')]
        al = Alignment(lines, [para('a spiritual meaning. [1] And more')])
        self.assertEqual(building_stones.footnotes(al, []), [dict(li=0, char=20, n=1, cite_ordinal=None)])

    def test_citation_of_another_sermon_is_not_taken(self):
        lines = [row(1, 'the Token. ~[Other - 65-1127B]~ Then')]
        al = Alignment(lines, [para('the Token. [1] Then')])
        self.assertEqual(building_stones.footnotes(al, [dict(n=1, date='63-0901M')]), [dict(li=0, char=11, n=1, cite_ordinal=None)])

    def test_day_first_reference_date_matches_the_citation(self):
        self.assertEqual(building_stones.parse_reference('“Croyez-vous” (20-08-50E), par. E78')['date'], '50-0820E')
        lines = [row(1, 'les habitudes. ~[Croyez-vous - 50-0820E]~ Puis')]
        al = Alignment(lines, [para('les habitudes. [2] Puis')])
        refs, _ = building_stones._references(dict(refs=[dict(n=1, text='“A” (63-0901M), par. 1'), dict(n=2, text='“Croyez-vous” (20-08-50E), par. E78')]))
        self.assertEqual(building_stones.footnotes(al, refs)[0]['cite_ordinal'], 0)

    def test_sermon_id_of_printed_dates(self):
        self.assertEqual([building_stones.sermon_id(d) for d in ('63-0901M', '29-06-57', '57.06.29', '12-31-60')], ['63-0901M', '57-0629', '57-0629', None])
        self.assertEqual(building_stones.parse_reference('“Знак” (01.09.63у), пар. 131')['date'], '63-0901')
        self.assertEqual(building_stones.parse_reference('«Հարցեր» (03.01.1954վ) պար.104')['date'], '54-0103')

    def test_reference_without_session_letter_matches_any_session(self):
        self.assertTrue(building_stones._cite_agreement('Знак - 63-0901M', dict(date='63-0901')))
        self.assertFalse(building_stones._cite_agreement('Token - 63-0901M', dict(date='63-0901E')))
        self.assertIsNone(building_stones._cite_agreement('Token', dict(date='63-0901E')))

    def test_marker_printed_out_of_order_is_dropped(self):
        lines = [row(1, 'one two. three four. five six. seven eight. nine ten.')]
        al = Alignment(lines, [para('one two. [1] three four. [2] five six. [9] seven eight. [3] nine ten. [4]')])
        self.assertEqual([f['n'] for f in building_stones.footnotes(al, [])], [1, 2, 3, 4])

    def test_a_number_used_again_for_the_same_source_is_kept(self):
        lines = [row(1, 'one two. three four. five six. seven eight.')]
        al = Alignment(lines, [para('one two. [1] three four. [2] five six. [1] seven eight. [3]')])
        self.assertEqual([f['n'] for f in building_stones.footnotes(al, [])], [1, 2, 1, 3])

    def test_marker_printed_before_the_excerpt_stays_at_its_start(self):
        lines = [row(1, 'Listen what the Prophet said:'), row(2, 'Now we know there were wars.')]
        al = Alignment(lines, [para('Listen what the Prophet said:'), para('[1] Now we know there were wars.')])
        self.assertEqual(building_stones.footnotes(al, []), [dict(li=1, char=0, n=1, cite_ordinal=None)])

    def test_marker_alone_on_a_line_closes_the_previous_excerpt(self):
        lines = [row(1, 'love, joy, peace.'), row(2, 'Whoever you are.')]
        al = Alignment(lines, [para('love, joy, peace.'), para('[1].', 'Whoever you are.')])
        self.assertEqual(building_stones.footnotes(al, []), [dict(li=0, char=17, n=1, cite_ordinal=None)])

    def test_markers_printed_together_share_the_citation_spot(self):
        lines = [row(1, 'les habitudes. ~[Croyez-vous - 50-0820E]~')]
        al = Alignment(lines, [para('les habitudes. [2] [3]')])
        notes = building_stones.footnotes(al, [])
        self.assertEqual([(f['n'], f['char'], f['cite_ordinal']) for f in notes], [(2, 15, 0), (3, 15, None)])


class ReferenceListTest(unittest.TestCase):
    def test_known_header(self):
        texts = ['Body ends here. [2]', 'Referenze:', '[1] “Disperazione” (63-0901E), par. 9', '[2] “Il Segno” (63-0901M), par. 131-137,', '200-203']
        self.assertEqual(pdf_extract.reference_list(texts), (1, 5, True))

    def test_header_in_any_language_is_a_short_line_ending_with_a_colon(self):
        texts = ['Body. [1]', 'Chifaniziro:', '[1] “Chitonzo” (62-1223), ndime 77', '[2] “Umboni” (63-1128M), ndime 26']
        self.assertEqual(pdf_extract.reference_list(texts), (1, 4, True))

    def test_list_without_header(self):
        texts = ['Body. [1] more body [2]', '[1] “A” (63-0901E), par. 9', '[2] “B” (64-0208), par. 1']
        self.assertEqual(pdf_extract.reference_list(texts), (1, 3, False))

    def test_marker_at_a_line_start_followed_by_prose_is_not_a_list(self):
        texts = ['[1].', 'Sijali wewe ni nani', 'bila lile agano', 'hasira ya Mungu', 'iko juu yako', 'hiyo ni kweli']
        self.assertIsNone(pdf_extract.reference_list(texts))

    def test_list_with_a_lost_bracket_and_text_after_it(self):
        texts = ['Body. [1]', 'Referinţe:', '[1] “A” (63-0901E), par. 9', '2] “B” (57-0908M)', '[3] “C” (65-0220)', 'A quotation after the list',
                 'that goes on', 'for a few lines']
        self.assertEqual(pdf_extract.reference_list(texts), (1, 5, True))

    def test_footer_starts_at_the_compiler_credit_and_its_rule(self):
        texts = ['[9] «Ծարավ» (19.09.65), պար. 258', '______________', 'Հոգևոր-շինությանքար№ 10', 'կազմող. Gerd Rodewald, Friedenstr. 69']
        self.assertEqual(pdf_extract._footer_start(texts), 1)

    def test_stray_marker_after_the_last_entry_ends_the_list(self):
        refs = pdf_extract._parse_reference_lines(['[1] “A” (64-0314), par. 71', '[2] “Ne T’appuie” (65-0120), par. 36 [12]'])
        self.assertEqual(refs, [dict(n=1, text='“A” (64-0314), par. 71'), dict(n=2, text='“Ne T’appuie” (65-0120), par. 36')])

    def test_entries_split_on_their_numbers(self):
        refs = pdf_extract._parse_reference_lines(['[1] “Token” (63-0901M), par. 131-', '137 [2] “Desperation” (63-0901E), par. 9'])
        self.assertEqual(refs, [dict(n=1, text='“Token” (63-0901M), par. 131-137'), dict(n=2, text='“Desperation” (63-0901E), par. 9')])


class RangeZipTest(unittest.TestCase):
    def test_zip_members_read_through_range_requests(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('pdf/1.pdf', b'%PDF church ages')
            archive.writestr('pdf/2/7.pdf', b'%PDF stone 7')
            archive.writestr('index/meta.json', b'{}')
        data = buffer.getvalue()
        calls = []

        def fake_request(url, headers=None, method='GET', attempts=4):
            start, end = map(int, headers['Range'][len('bytes='):].split('-'))
            calls.append((start, end))
            return 206, {}, data[start:end + 1]

        original = sources._request
        sources._request = fake_request
        try:
            remote = sources.HttpRangeFile('https://example.invalid/pack.zip', len(data))
            with zipfile.ZipFile(remote) as archive:
                names = [i.filename for i in archive.infolist() if sources._needed_member(i.filename, {1, 2})]
                self.assertEqual(names, ['pdf/1.pdf', 'pdf/2/7.pdf'])
                self.assertEqual(archive.read('pdf/2/7.pdf'), b'%PDF stone 7')
        finally:
            sources._request = original
        self.assertTrue(calls)

    def test_only_the_books_asked_for(self):
        self.assertFalse(sources._needed_member('pdf/2/7.pdf', {1}))
        self.assertFalse(sources._needed_member('pdf/4.pdf', {1, 2}))
        self.assertTrue(sources._needed_member('pdf/1.pdf', {1}))


CATALOGUE = '''
CREATE TABLE book_language (isar_id INTEGER PRIMARY KEY, code TEXT);
CREATE TABLE book_package (language_isar_id INTEGER, position INTEGER, file TEXT, file_size TEXT, storage_path TEXT, title TEXT, type TEXT, url TEXT);
CREATE TABLE book (isar_id INTEGER PRIMARY KEY);
CREATE TABLE book_title (isar_id INTEGER PRIMARY KEY, book_isar_id INTEGER, language_isar_id INTEGER, surfaces TEXT);
CREATE TABLE book_chapter (isar_id INTEGER PRIMARY KEY, chapter_index TEXT, idx INTEGER, title TEXT, book_title_isar_id INTEGER);
INSERT INTO book_language VALUES (10, 'en'), (11, 'ar');
INSERT INTO book_package VALUES (10, 0, 'f', '6.90 MB', 'books/en.zip', 't', '["text"]', 'u'), (11, 0, 'f', '0.00 MB', 'books/ar.zip', 't', '["text"]', 'u');
INSERT INTO book VALUES (1), (2);
INSERT INTO book_title VALUES (100, 1, 10, '["pdf","text"]'), (101, 2, 10, '["pdf","text"]'), (102, 2, 11, '["pdf"]');
INSERT INTO book_chapter VALUES (1000, '1', 0, 'One', 100), (1001, '38B', 37, 'Stone', 101);
'''


class CatalogueAndValidationTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript(CATALOGUE)

    def layer(self, marks, references=()):
        rows = dict(pack=('books/en.zip', '6.90 MB'), chapters=[(37, '38', None, '1', '4')], marks=marks, references=list(references))
        layer_db.write(self.db, {('en', 2): rows})

    def test_catalogue_keeps_languages_with_text_and_pdf(self):
        cat = sources.catalogue(self.db)
        self.assertEqual(list(cat), ['en'])
        self.assertEqual(cat['en']['books'][2], [dict(idx=37, label='38B', title='Stone')])

    def test_valid_layer_round_trips(self):
        marks = [(37, 1, 'page', 0, '1', None), (37, 2, 'footnote', 13, '1', 0)]
        refs = [(37, 1, 'Token', '63-0901M', 'par. 1', '“Token” (63-0901M), par. 1')]
        self.layer(marks, refs)
        pack = {'en': [dict(book_id=2, chapter_index=37, line_index=1, content_kind=0, text='Words'),
                       dict(book_id=2, chapter_index=37, line_index=2, content_kind=0, text='Then he said ~[Token - 63-0901M]~')]}
        self.assertEqual(validate(self.db, pack), [])
        kept = layer_db.read_book(self.db, 'en', 2)
        self.assertEqual(kept['marks'], marks)
        self.assertEqual(kept['references'], refs)

    def test_validation_catches_broken_invariants(self):
        self.layer([(37, 1, 'page', 0, '3', None), (37, 2, 'page', 0, '2', None), (37, 9, 'footnote', 0, '1', 0), (99, 1, 'page', 0, '1', None)],
                   [(37, 2, None, None, None, ' ')])
        pack = {'en': [dict(book_id=2, chapter_index=37, line_index=1, content_kind=0, text='a'),
                       dict(book_id=2, chapter_index=37, line_index=2, content_kind=0, text='b')]}
        problems = '\n'.join(validate(self.db, pack))
        self.assertIn('page 2 after page 3', problems)
        self.assertIn('footnote on missing line 9', problems)
        self.assertIn('marks on chapter 99 that has no chapter row', problems)
        self.assertIn('reference [2] has no text', problems)

    def test_layer_for_another_pack_is_reported(self):
        layer_db.write(self.db, {('en', 2): dict(pack=('books/en-old.zip', '6.80 MB'), chapters=[], marks=[], references=[])})
        self.assertIn('layer built for pack', validate(self.db)[0])


if __name__ == '__main__':
    unittest.main()
