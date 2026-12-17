import { formatSupabaseError, isMissingSchemaError } from '../lib/supabaseClient';
import { supabase } from '../supabaseClient.js';
import type { NeetSubject } from '../types/community';
import type {
  NeetQuestionItem,
  QuestionValidationResult,
  QuizAttemptRecord,
} from '../types/questionBank';
import type { CrudResult } from './supabaseSync';

/**
 * Robust CSV parser handling quoted fields containing commas and newlines.
 */
export function parseCsvText(csvText: string): Array<Record<string, string>> {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((f) => f.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }
  currentRow.push(currentField.trim());
  if (currentRow.some((f) => f.length > 0)) {
    lines.push(currentRow);
  }

  if (lines.length === 0) return [];

  const headers = lines[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, '_'));
  const rows: Array<Record<string, string>> = [];

  for (let r = 1; r < lines.length; r++) {
    const rowValues = lines[r];
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = rowValues[c] ?? '';
    }
    rows.push(rowObj);
  }

  return rows;
}

/**
 * Validates raw imported rows and maps them to NeetQuestionItem objects.
 */
export function validateAndParseQuestions(
  rawRows: Array<Record<string, string>>,
  defaultSubject: NeetSubject = 'Biology',
  defaultChapter: string = 'Animal Tissues'
): { validQuestions: NeetQuestionItem[]; validationResults: QuestionValidationResult[] } {
  const validationResults: QuestionValidationResult[] = [];
  const validQuestions: NeetQuestionItem[] = [];
  const seenCodes = new Set<string>();
  const seenTexts = new Set<string>();

  rawRows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    const code = (row.code || row.question_code || '').trim();
    const questionText = (row.question || row.question_text || row.text || '').trim();
    const opt1 = (row.option_1 || row.option1 || row.opt1 || '').trim();
    const opt2 = (row.option_2 || row.option2 || row.opt2 || '').trim();
    const opt3 = (row.option_3 || row.option3 || row.opt3 || '').trim();
    const opt4 = (row.option_4 || row.option4 || row.opt4 || '').trim();
    const correctOptRaw = (row.correct_option || row.correct || '').trim();
    const correctAnswerText = (row.correct_answer || row.answer || '').trim();
    const explanation = (row.explanation || row.solution || '').trim();
    const subject = (row.subject || defaultSubject).trim() as NeetSubject;
    const chapter = (row.chapter || defaultChapter).trim();
    const difficulty = (row.difficulty || 'Medium').trim() as 'Easy' | 'Medium' | 'Hard';

    if (!questionText) {
      validationResults.push({
        valid: false,
        rowNumber,
        error: 'Missing question text.',
      });
      return;
    }

    if (!opt1 || !opt2 || !opt3 || !opt4) {
      validationResults.push({
        valid: false,
        rowNumber,
        error: 'One or more of the 4 options are missing.',
      });
      return;
    }

    const options = [opt1, opt2, opt3, opt4];

    // Determine correct option index (1-4)
    let correctOptionNum = Number(correctOptRaw);
    if (!Number.isInteger(correctOptionNum) || correctOptionNum < 1 || correctOptionNum > 4) {
      // Try matching correctAnswerText against options
      const matchedIdx = options.findIndex(
        (o) => o.toLowerCase() === correctAnswerText.toLowerCase()
      );
      if (matchedIdx >= 0) {
        correctOptionNum = matchedIdx + 1;
      } else {
        validationResults.push({
          valid: false,
          rowNumber,
          error: `Invalid correct option ("${correctOptRaw}") or mismatch with options.`,
        });
        return;
      }
    }

    const correctAns = correctAnswerText || options[correctOptionNum - 1];

    if (code && seenCodes.has(code)) {
      validationResults.push({
        valid: false,
        rowNumber,
        error: `Duplicate question code: "${code}".`,
      });
      return;
    }

    if (seenTexts.has(questionText.toLowerCase())) {
      validationResults.push({
        valid: false,
        rowNumber,
        error: 'Duplicate question text.',
      });
      return;
    }

    if (code) seenCodes.add(code);
    seenTexts.add(questionText.toLowerCase());

    const item: NeetQuestionItem = {
      id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      code: code || undefined,
      subject: ['Physics', 'Chemistry', 'Biology', 'Strategy'].includes(subject)
        ? subject
        : defaultSubject,
      chapter: chapter || defaultChapter,
      difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
      questionText,
      options,
      correctOption: correctOptionNum,
      correctAnswer: correctAns,
      explanation: explanation || 'No explanation provided.',
      isPublished: true,
    };

    validQuestions.push(item);
    validationResults.push({
      valid: true,
      rowNumber,
      question: item,
    });
  });

  return { validQuestions, validationResults };
}

export const FALLBACK_ANIMAL_TISSUES_QUESTIONS: NeetQuestionItem[] = [
  {
    id: 'bio-at-001',
    code: 'BIO-AT-001',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Endothelium lining a blood vessel is formed of which type of tissue?',
    options: [
      'Ciliated epithelium',
      'Simple squamous epithelium',
      'Cuboidal epithelium',
      'Columnar epithelium',
    ],
    correctOption: 2,
    correctAnswer: 'Simple squamous epithelium',
    explanation: 'Blood vessels ke andar ki smooth lining (endothelium) single layer of flat scale-like cells se bani hoti hai, jo simple squamous epithelium ka example hai. Isse blood flow mein friction kam hota hai aur substances ka diffusion aasaan rehta hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-002',
    code: 'BIO-AT-002',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Cells of squamous epithelium are typically:',
    options: [
      'Columnar and tall',
      'Tall with elongated nuclei',
      'Cube-like with central round nuclei',
      'Flat plate-like with irregular boundaries',
    ],
    correctOption: 4,
    correctAnswer: 'Flat plate-like with irregular boundaries',
    explanation: 'Squamous epithelium ki cells thin aur flat (tile/plate-like) hoti hain aur inki boundaries irregular hoti hain, jisse yeh tightly fit hokar ek smooth layer banati hain.',
    isPublished: true,
  },
  {
    id: 'bio-at-003',
    code: 'BIO-AT-003',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Easy',
    questionText: 'Goblet cells are an example of:',
    options: [
      'Unicellular glands',
      'Multicellular glands',
      'Endocrine glands without vesicles',
      'Stratified glandular epithelium',
    ],
    correctOption: 1,
    correctAnswer: 'Unicellular glands',
    explanation: 'Goblet cells isolated single glandular cells hoti hain (jaise alimentary canal ki lining mein) jo mucus secrete karti hain. Isliye inhe unicellular glands kaha jata hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-004',
    code: 'BIO-AT-004',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Simple epithelium is structurally made up of:',
    options: [
      'Multiple layers of dead keratinised cells',
      'Compactly packed single layer of cells',
      'Loosely arranged cells in abundant matrix',
      'Non-cellular layer of hyaluronic acid',
    ],
    correctOption: 2,
    correctAnswer: 'Compactly packed single layer of cells',
    explanation: 'Simple epithelium mein cells ki ek hi continuous, compact layer hoti hai jo basement membrane par rest karti hai. Yeh absorption, secretion aur diffusion wale areas mein milti hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-005',
    code: 'BIO-AT-005',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Compound squamous epithelium is found in which of the following locations?',
    options: [
      'Stomach inner wall',
      'Intestine lining',
      'Pharynx',
      'Alveoli of lungs',
    ],
    correctOption: 3,
    correctAnswer: 'Pharynx',
    explanation: 'Compound epithelium mein ek se zyada layers hoti hain aur iska main kaam protection dena hota hai (jaise dry surface of skin, moist surface of buccal cavity aur pharynx). Stomach aur intestine mein mainly simple epithelium hoti hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-006',
    code: 'BIO-AT-006',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'The epithelium present in the innermost layer lining the stomach and intestine is mainly:',
    options: [
      'Columnar',
      'Ciliated',
      'Stratified squamous',
      'Keratinised',
    ],
    correctOption: 1,
    correctAnswer: 'Columnar',
    explanation: 'Stomach aur intestine ki inner lining mein tall aur slender cells hoti hain jinke nuclei base ke paas hote hain—ise simple columnar epithelium kehte hain. Yeh secretion aur absorption mein madad karti hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-007',
    code: 'BIO-AT-007',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Ciliated epithelium commonly occurs in:',
    options: [
      'Trachea and fallopian tubes',
      'Trachea and liver',
      'Stomach and kidneys',
      'Skin epidermis and cornea',
    ],
    correctOption: 1,
    correctAnswer: 'Trachea and fallopian tubes',
    explanation: 'Jab columnar ya cuboidal cells ke free surface par cilia hote hain, toh use ciliated epithelium kehte hain. Yeh particles ya cells ko ek direction mein move karati hai—jaise bronchioles/trachea mein mucus ko aur fallopian tubes mein ova ko.',
    isPublished: true,
  },
  {
    id: 'bio-at-008',
    code: 'BIO-AT-008',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Easy',
    questionText: 'Microvilli present on the free surface of epithelial cells help to:',
    options: [
      'Increase the surface area',
      'Protect the cells from mechanical shock',
      'Engulf foreign pathogens',
      'Contract and move the tissue',
    ],
    correctOption: 1,
    correctAnswer: 'Increase the surface area',
    explanation: 'Microvilli microscopic finger-like projections hote hain (jaise intestinal absorptive cells mein) jo absorption aur secretion ke liye surface area ko kaafi badha dete hain.',
    isPublished: true,
  },
  {
    id: 'bio-at-009',
    code: 'BIO-AT-009',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Which of the following intercellular junctions helps to stop substances from leaking across a tissue?',
    options: [
      'Adhering junctions',
      'Gap junctions',
      'Tight junctions',
      'Desmosomes alone',
    ],
    correctOption: 3,
    correctAnswer: 'Tight junctions',
    explanation: 'Epithelial cells ke beech tight junctions plasma membranes ko tightly seal karte hain taaki fluid ya substances tissue ke across leak na karein.',
    isPublished: true,
  },
  {
    id: 'bio-at-010',
    code: 'BIO-AT-010',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Which of the following glands does not have a duct (ductless gland)?',
    options: [
      'Salivary gland',
      'Adrenal gland',
      'Intestinal gland',
      'Sweat gland',
    ],
    correctOption: 2,
    correctAnswer: 'Adrenal gland',
    explanation: 'Endocrine glands ductless hoti hain aur apne secretions (hormones) ko seedha surrounding fluid/bloodstream mein release karti hain. Adrenal gland ek endocrine gland hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-011',
    code: 'BIO-AT-011',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Cartilage-forming cells in connective tissue are known as:',
    options: ['Chondrocytes', 'Osteocytes', 'Mast cells', 'Platelets'],
    correctOption: 1,
    correctAnswer: 'Chondrocytes',
    explanation: 'Cartilage ke matrix mein paayi jaane waali cells ko chondrocytes kehte hain jo lacunae ke andar rehti hain, jabki bone ki cells ko osteocytes kaha jata hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-012',
    code: 'BIO-AT-012',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Osteocytes are primarily the mature cells of which tissue?',
    options: ['Areolar tissue', 'Bone', 'Adipose tissue', 'Blood'],
    correctOption: 2,
    correctAnswer: 'Bone',
    explanation: 'Bone tissue ke cells ko osteocytes kehte hain jo hard aur calcified matrix ke andar small cavities (lacunae) mein sthit hote hain.',
    isPublished: true,
  },
  {
    id: 'bio-at-013',
    code: 'BIO-AT-013',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Hard',
    questionText: 'Which statement is true regarding the matrix of bone and its lacunae?',
    options: [
      'Bone matrix has concentric layers/lamellae with osteocytes in lacunae',
      'Lacunae are layers of bone matrix itself',
      'Bone matrix has no calcium or phosphate salts',
      'Fluid connective tissue has dense collagen bundles like bone',
    ],
    correctOption: 1,
    correctAnswer: 'Bone matrix has concentric layers/lamellae with osteocytes in lacunae',
    explanation: 'Bone ka matrix hard aur non-pliable hota hai jisme calcium salts aur collagen fibres hote hain; cells (osteocytes) lacunae naam ki spaces mein rehte hain, lacunae khud matrix ki layers nahi hoti.',
    isPublished: true,
  },
  {
    id: 'bio-at-014',
    code: 'BIO-AT-014',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Easy',
    questionText: 'Which type of tissue mainly stores fat in the body and is found in subcutaneous regions?',
    options: ['Adipose tissue', 'Fluid connective tissue', 'Lymphatic tissue', 'Hyaline cartilage'],
    correctOption: 1,
    correctAnswer: 'Adipose tissue',
    explanation: 'Adipose tissue loose connective tissue ka ek prakaar hai jo excess nutrients ko fat ke roop mein store karta hai aur insulation/cushioning deta hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-015',
    code: 'BIO-AT-015',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Bone marrow is biologically significant mainly because it is a site for:',
    options: [
      'Production of blood cells (haematopoiesis)',
      'Secretion of digestive enzymes',
      'Filtration of urine',
      'Nerve impulse conduction',
    ],
    correctOption: 1,
    correctAnswer: 'Production of blood cells (haematopoiesis)',
    explanation: 'Bone marrow (especially red bone marrow in some bones) mein blood cells (RBCs, WBCs, platelets) ka formation hota hai, jo body ke oxygen transport aur immunity ke liye zaroori hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-016',
    code: 'BIO-AT-016',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Which two inorganic salts are characteristically abundant in the hard matrix of bone?',
    options: [
      'Sodium chloride and potassium chloride',
      'Calcium phosphate and calcium carbonate',
      'Iron sulphate and magnesium oxide',
      'Calcium nitrate and ammonium chloride',
    ],
    correctOption: 2,
    correctAnswer: 'Calcium phosphate and calcium carbonate',
    explanation: 'Bone ke matrix ko hardness aur rigidity dene mein calcium salts—khaaskar calcium phosphate aur calcium carbonate—ka bada role hota hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-017',
    code: 'BIO-AT-017',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Easy',
    questionText: 'A ligament primarily connects:',
    options: ['Muscle to skin', 'Bone to bone', 'Muscle to muscle', 'Muscle to bone'],
    correctOption: 2,
    correctAnswer: 'Bone to bone',
    explanation: 'Dense regular connective tissue mein ligaments ek bone ko doosri bone se jodte hain aur joint ko stability dete hain, jabki skeletal muscle ko bone se tendon jodta hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-018',
    code: 'BIO-AT-018',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Which structure is a characteristic feature of mammalian compact (long) bone?',
    options: ['Haversian canals', 'Ciliated borders', 'Alveolar air sacs', 'Sieve tubes'],
    correctOption: 1,
    correctAnswer: 'Haversian canals',
    explanation: 'Mammalian long bones ke compact region mein Haversian systems (osteons) aur Haversian canals paaye jaate hain, jinse blood vessels aur nerves guzarti hain.',
    isPublished: true,
  },
  {
    id: 'bio-at-019',
    code: 'BIO-AT-019',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Areolar connective tissue serves as a support framework beneath epithelium and helps join:',
    options: [
      'Skin/epithelium with underlying tissues',
      'Only voluntary muscles to cranium',
      'Red blood cells to platelets',
      'Neurons to glial cells only',
    ],
    correctOption: 1,
    correctAnswer: 'Skin/epithelium with underlying tissues',
    explanation: 'Areolar tissue loose connective tissue hai jo skin ke neeche aur kai organs mein milta hai; ismein fibroblasts, macrophages aur mast cells hote hain aur yeh tissues ko support/attach karta hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-020',
    code: 'BIO-AT-020',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Easy',
    questionText: 'Which cells secrete collagen fibres in connective tissue?',
    options: ['Macrophages', 'Fibroblasts', 'Erythrocytes', 'Thrombocytes'],
    correctOption: 2,
    correctAnswer: 'Fibroblasts',
    explanation: 'Fibroblasts connective tissue ki mukhya fibre-producing cells hain jo collagen aur elastin fibres banati aur secrete karti hain.',
    isPublished: true,
  },
  {
    id: 'bio-at-021',
    code: 'BIO-AT-021',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Medium',
    questionText: 'Which group consists exclusively of connective tissues?',
    options: [
      'Blood, Bone, Skin',
      'Blood, Bone, Muscle',
      'Bone, Tendon, Muscle',
      'Cartilage, Bone, Blood',
    ],
    correctOption: 4,
    correctAnswer: 'Cartilage, Bone, Blood',
    explanation: 'Cartilage (supporting connective tissue), bone (supporting connective tissue), aur blood (fluid connective tissue)—ye teeno connective tissue ke prakaar hain. Muscle ek alag tissue type hai.',
    isPublished: true,
  },
  {
    id: 'bio-at-022',
    code: 'BIO-AT-022',
    subject: 'Biology',
    chapter: 'Animal Tissues',
    difficulty: 'Hard',
    questionText: 'Fluid connective tissue (such as blood) differs from typical fibrous connective tissue because its matrix:',
    options: [
      'Is a fibre-free fluid rather than fibre-secreting matrix by those cells',
      'Is made of keratinised dead layers',
      'Contains no formed elements',
      'Remains static without circulation',
    ],
    correctOption: 1,
    correctAnswer: 'Is a fibre-free fluid rather than fibre-secreting matrix by those cells',
    explanation: 'Blood ek fluid connective tissue hai jisme plasma (fluid matrix) aur formed elements (RBCs, WBCs, platelets) hote hain; iske circulating cells khud fibres secrete nahi karte.',
    isPublished: true,
  },
];

export async function loadNeetQuestions(params?: {
  subject?: string;
  chapter?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<CrudResult<NeetQuestionItem[]>> {
  try {
    let query = supabase
      .from('neet_questions')
      .select('*')
      .eq('is_published', true)
      .order('created_at', { ascending: false });

    if (params?.subject && params.subject !== 'All') {
      query = query.eq('subject', params.subject);
    }
    if (params?.chapter && params.chapter !== 'All') {
      query = query.eq('chapter', params.chapter);
    }
    if (params?.search) {
      query = query.ilike('question_text', `%${params.search}%`);
    }
    if (params?.limit) {
      query = query.limit(params.limit);
    }
    if (params?.offset) {
      query = query.range(params.offset, params.offset + (params.limit ?? 50) - 1);
    } else {
      query = query.limit(100);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingSchemaError(error)) {
        let filtered = FALLBACK_ANIMAL_TISSUES_QUESTIONS;
        if (params?.subject && params.subject !== 'All') {
          filtered = filtered.filter((q) => q.subject === params.subject);
        }
        if (params?.chapter && params.chapter !== 'All') {
          filtered = filtered.filter((q) => q.chapter.toLowerCase() === params.chapter?.toLowerCase());
        }
        return { ok: true, data: filtered };
      }
      return { ok: false, error: formatSupabaseError(error, 'Failed to load NEET questions.') };
    }

    let items: NeetQuestionItem[] = (data ?? []).map((row) => ({
      id: String(row.id),
      code: row.code ? String(row.code) : undefined,
      subject: row.subject as NeetSubject,
      chapter: String(row.chapter),
      difficulty: row.difficulty as 'Easy' | 'Medium' | 'Hard',
      questionText: String(row.question_text),
      options: Array.isArray(row.options) ? (row.options as string[]) : [],
      correctOption: Number(row.correct_option ?? 1),
      correctAnswer: String(row.correct_answer),
      explanation: String(row.explanation ?? ''),
      imagePath: row.image_path ? String(row.image_path) : undefined,
      isPublished: Boolean(row.is_published),
      createdBy: row.created_by ? String(row.created_by) : undefined,
      createdAt: row.created_at ? String(row.created_at) : undefined,
    }));

    if (items.length === 0) {
      let filtered = FALLBACK_ANIMAL_TISSUES_QUESTIONS;
      if (params?.subject && params.subject !== 'All') {
        filtered = filtered.filter((q) => q.subject === params.subject);
      }
      if (params?.chapter && params.chapter !== 'All') {
        filtered = filtered.filter((q) => q.chapter.toLowerCase() === params.chapter?.toLowerCase());
      }
      if (filtered.length > 0) {
        return { ok: true, data: filtered };
      }
    }

    return { ok: true, data: items };
  } catch (err) {
    let filtered = FALLBACK_ANIMAL_TISSUES_QUESTIONS;
    if (params?.subject && params.subject !== 'All') {
      filtered = filtered.filter((q) => q.subject === params.subject);
    }
    if (params?.chapter && params.chapter !== 'All') {
      filtered = filtered.filter((q) => q.chapter.toLowerCase() === params.chapter?.toLowerCase());
    }
    return { ok: true, data: filtered };
  }
}

export async function importQuestionsToSupabase(
  userId: string,
  questions: NeetQuestionItem[]
): Promise<CrudResult<number>> {
  if (questions.length === 0) return { ok: true, data: 0 };

  try {
    const rows = questions.map((q) => ({
      code: q.code || null,
      subject: q.subject,
      chapter: q.chapter,
      difficulty: q.difficulty,
      question_text: q.questionText,
      options: q.options,
      correct_option: q.correctOption,
      correct_answer: q.correctAnswer,
      explanation: q.explanation,
      image_path: q.imagePath || null,
      is_published: q.isPublished,
      created_by: userId,
    }));

    // Upsert in batches of 100 to support 10,000+ questions efficiently
    const batchSize = 100;
    let importedCount = 0;

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const { error } = await supabase
        .from('neet_questions')
        .upsert(batch, { onConflict: 'code', ignoreDuplicates: false });

      if (error) {
        if (isMissingSchemaError(error)) {
          return {
            ok: false,
            schemaPending: true,
            error: 'Question bank tables are not created yet. Run the SQL migration in Supabase SQL Editor.',
          };
        }
        return { ok: false, error: formatSupabaseError(error, 'Failed to import questions batch.') };
      }
      importedCount += batch.length;
    }

    return { ok: true, data: importedCount };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error importing questions.') };
  }
}

export async function saveQuizAttempt(
  userId: string,
  attempt: Omit<QuizAttemptRecord, 'id' | 'userId' | 'createdAt'>
): Promise<CrudResult<QuizAttemptRecord>> {
  try {
    const payload = {
      user_id: userId,
      session_id: attempt.sessionId,
      subject: attempt.subject || null,
      chapter: attempt.chapter || null,
      total_questions: attempt.totalQuestions,
      correct_count: attempt.correctCount,
      incorrect_count: attempt.incorrectCount,
      score_percentage: attempt.scorePercentage,
      answers_snapshot: attempt.answersSnapshot,
    };

    const { data, error } = await supabase
      .from('neet_quiz_attempts')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingSchemaError(error)) {
        return {
          ok: false,
          schemaPending: true,
          error: 'Quiz attempt tables are not created yet. Run the SQL migration.',
        };
      }
      return { ok: false, error: formatSupabaseError(error, 'Failed to save quiz attempt.') };
    }

    const record: QuizAttemptRecord = {
      id: String(data.id),
      userId: String(data.user_id),
      sessionId: String(data.session_id),
      subject: data.subject ? String(data.subject) : undefined,
      chapter: data.chapter ? String(data.chapter) : undefined,
      totalQuestions: Number(data.total_questions),
      correctCount: Number(data.correct_count),
      incorrectCount: Number(data.incorrect_count),
      scorePercentage: Number(data.score_percentage),
      answersSnapshot: Array.isArray(data.answers_snapshot) ? data.answers_snapshot : [],
      createdAt: String(data.created_at),
    };

    return { ok: true, data: record };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error saving quiz attempt.') };
  }
}

export async function loadUserQuizAttempts(
  userId: string
): Promise<CrudResult<QuizAttemptRecord[]>> {
  try {
    const { data, error } = await supabase
      .from('neet_quiz_attempts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaPending: true, data: [] };
      }
      return { ok: false, error: formatSupabaseError(error, 'Failed to load quiz history.') };
    }

    const records: QuizAttemptRecord[] = (data ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      sessionId: String(row.session_id),
      subject: row.subject ? String(row.subject) : undefined,
      chapter: row.chapter ? String(row.chapter) : undefined,
      totalQuestions: Number(row.total_questions),
      correctCount: Number(row.correct_count),
      incorrectCount: Number(row.incorrect_count),
      scorePercentage: Number(row.score_percentage),
      answersSnapshot: Array.isArray(row.answers_snapshot) ? row.answers_snapshot : [],
      createdAt: String(row.created_at),
    }));

    return { ok: true, data: records };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error loading quiz history.') };
  }
}
