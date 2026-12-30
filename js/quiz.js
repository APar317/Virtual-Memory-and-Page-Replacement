/**
 * Interactive Pretest (5 MCQs) & Posttest (6 MCQs) Engine for Experiment 7
 * Hides answers until Submit Quiz is clicked, validates all questions answered,
 * displays per-question explanation + score badge, and supports Retake Quiz.
 */
(function (global) {
  'use strict';

  const QUIZZES = {
    pretest: {
      storageKey: 'exp7_vlabs_pretest_score',
      questions: [
        {
          id: 'pre_q1',
          question: '1. In virtual memory systems, what is the primary difference between a Page and a Frame?',
          options: [
            'A page is a fixed-size block of virtual memory; a frame is an equal-size block of physical RAM.',
            'A page resides in CPU cache; a frame resides on the hard disk.',
            'A frame is always twice the size of a page.',
            'There is no difference; both terms mean disk sectors.'
          ],
          correctIndex: 0,
          explanation:
            'Virtual address space is divided into Pages, while physical main memory is partitioned into Frames of the exact same size so any page maps cleanly into any frame.'
        },
        {
          id: 'pre_q2',
          question: '2. When does a Page Fault occur?',
          options: [
            'Whenever the CPU reads a variable from L1 cache.',
            'When the CPU references a virtual page whose Valid/Present bit (\\(V\\)) in the Page Table is \\(0\\) (not in physical RAM).',
            'Only when physical RAM has zero free frames.',
            'When two instructions access the same physical frame.'
          ],
          correctIndex: 1,
          explanation:
            'A page fault occurs whenever a requested page is absent from physical memory (\\(V = 0\\)), regardless of whether a free frame exists or replacement is needed.'
        },
        {
          id: 'pre_q3',
          question: '3. Which hardware/OS mechanism translates a Virtual Page Number (VPN) into a Physical Frame Number (PFN)?',
          options: [
            'ALU and Instruction Decoder',
            'DMA Controller',
            'MMU using the Page Table (accelerated by TLB)',
            'Interrupt Vector Table'
          ],
          correctIndex: 2,
          explanation:
            'The Memory Management Unit (MMU) translates VPN to PFN via the Page Table and caches recent translations in the Translation Lookaside Buffer (TLB).'
        },
        {
          id: 'pre_q4',
          question: '4. What is the purpose of a Reference Bit (\\(R\\)) inside a Page Table Entry?',
          options: [
            'To mark whether a page is read-only or writable.',
            'To indicate whether the page has been accessed recently since its bit was last cleared.',
            'To count total arithmetic instructions executed.',
            'To store the disk cylinder number.'
          ],
          correctIndex: 1,
          explanation:
            'Hardware sets \\(\\mathbf{R = 1}\\) whenever a page is read or written; Second Chance and Clock inspect \\(R\\) to avoid evicting recently referenced pages.'
        },
        {
          id: 'pre_q5',
          question: '5. If a Page Fault occurs while at least one free physical frame is available, how many victim replacements happen?',
          options: [
            '1 victim replacement',
            '2 victim replacements',
            '\\(0\\) replacements (the page is loaded directly into the free frame)',
            'All existing frames are flushed'
          ],
          correctIndex: 2,
          explanation:
            'Cold-start faults into empty frames are still Page Faults, but they require \\(\\mathbf{0}\\) <strong>victim replacements</strong>.'
        }
      ]
    },
    posttest: {
      storageKey: 'exp7_vlabs_posttest_score',
      questions: [
        {
          id: 'post_q1',
          question: '1. For the reference string "1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5", how many page faults does FIFO produce with \\(3\\) frames vs. \\(4\\) frames?',
          options: [
            '\\(10\\) faults with \\(3\\) frames; \\(9\\) faults with \\(4\\) frames',
            '\\(9\\) faults with \\(3\\) frames; \\(10\\) faults with \\(4\\) frames (Belady\'s Anomaly)',
            '\\(8\\) faults with \\(3\\) frames; \\(8\\) faults with \\(4\\) frames',
            '\\(12\\) faults with \\(3\\) frames; \\(6\\) faults with \\(4\\) frames'
          ],
          correctIndex: 1,
          explanation:
            'FIFO suffers <strong>\\(9\\) faults</strong> at \\(3\\) frames and increases to <strong>\\(10\\) faults</strong> at \\(4\\) frames &mdash; the classic demonstration of <strong>Belady\'s Anomaly</strong>.'
        },
        {
          id: 'post_q2',
          question: '2. Why can LRU and Optimal NEVER exhibit Belady\'s Anomaly?',
          options: [
            'Because they both use reference bits.',
            'Because both are Stack Algorithms satisfying the inclusion property (contents of \\(F\\) frames are always a subset of \\(F + 1\\) frames).',
            'Because they never experience cold-start faults.',
            'Because they replace pages randomly.'
          ],
          correctIndex: 1,
          explanation:
            'Stack algorithms satisfy \\(\\mathbf{C(F, t) \\subseteq C(F + 1, t)}\\) at every step \\(t\\), mathematically guaranteeing page faults cannot increase when frames increase.'
        },
        {
          id: 'post_q3',
          question: '3. In the Clock algorithm, if the clock hand points to Frame 2 holding Page 5 with \\(R = 1\\), and a Page Fault occurs, what happens first?',
          options: [
            'Page 5 is immediately evicted.',
            '\\(R\\) is cleared from \\(1\\) to \\(0\\), and the clock hand advances clockwise to Frame 3 without evicting Page 5.',
            'All frames are cleared to \\(R = 0\\) at once.',
            'The clock hand moves counter-clockwise.'
          ],
          correctIndex: 1,
          explanation:
            'A frame with \\(R = 1\\) receives a second chance: its Reference Bit flips \\(\\mathbf{R: 1 \\rightarrow 0}\\) and the hand advances clockwise to inspect the next frame.'
        },
        {
          id: 'post_q4',
          question: '4. On a Page Hit in FIFO vs. LRU, how does internal tracking metadata update?',
          options: [
            'Both FIFO and LRU move the hit page to the newest/MRU position.',
            'FIFO leaves arrival order unchanged; LRU moves the hit page to the Most Recently Used (MRU) position.',
            'LRU leaves order unchanged; FIFO rotates its queue.',
            'Both reset all timestamps to zero.'
          ],
          correctIndex: 1,
          explanation:
            'FIFO tracks arrival time only (hits do not refresh arrival order), whereas LRU tracks last-used recency (hits promote the page to MRU).'
        },
        {
          id: 'post_q5',
          question: '5. Why is Optimal Page Replacement not directly implementable in a general-purpose OS kernel?',
          options: [
            'It consumes too much RAM for counters.',
            'It requires exact knowledge of all future page references before they occur.',
            'It suffers worse Belady\'s Anomaly than FIFO.',
            'It only works on 2 frames.'
          ],
          correctIndex: 1,
          explanation:
            'Future program memory accesses depend on dynamic inputs and branches, making exact future lookahead impossible in real systems.'
        },
        {
          id: 'post_q6',
          question: '6. Suppose a reference string of length \\(N = 20\\) produces \\(F = 12\\) Page Faults and \\(3\\) cold-frame fills. How many Page Hits (\\(H\\)) and Victim Replacements occurred?',
          options: [
            '\\(8\\) Page Hits and \\(9\\) Victim Replacements',
            '\\(8\\) Page Hits and \\(12\\) Victim Replacements',
            '\\(12\\) Page Hits and \\(8\\) Victim Replacements',
            '\\(9\\) Page Hits and \\(3\\) Victim Replacements'
          ],
          correctIndex: 0,
          explanation:
            'Total Hits \\(\\mathbf{H = N - F = 20 - 12 = 8}\\). Since \\(3\\) faults filled empty frames, only \\(\\mathbf{12 - 3 = 9}\\) faults required evicting a victim page.'
        }
      ]
    }
  };

  function renderQuiz(containerId, quizType) {
    const container = document.getElementById(containerId);
    const quiz = QUIZZES[quizType];
    if (!container || !quiz) return;

    const total = quiz.questions.length;
    const letters = ['a', 'b', 'c', 'd'];
    let html = '<div class="quiz-container">';

    quiz.questions.forEach((q) => {
      html += `<div class="quiz-question-card" data-qid="${q.id}">`;
      html += `<div class="quiz-question-text">${q.question}</div>`;
      html += '<div class="quiz-options">';
      q.options.forEach((optText, oIdx) => {
        const inputId = `${q.id}_opt_${oIdx}`;
        html += `
          <label class="quiz-option-label" for="${inputId}" data-opt-index="${oIdx}">
            <input type="radio" name="${q.id}" id="${inputId}" value="${oIdx}">
            <span><strong>${letters[oIdx]}:</strong> ${optText}</span>
          </label>
        `;
      });
      html += '</div>';
      html += `<div class="quiz-feedback" id="fb_${q.id}"></div>`;
      html += '</div>';
    });

    html += `
      <div class="quiz-actions">
        <button type="button" class="vl-btn vl-btn-primary" id="submitQuizBtn_${quizType}">Submit Quiz</button>
        <button type="button" class="vl-btn vl-btn-outline" id="retakeQuizBtn_${quizType}" style="display:none;">Retake Quiz</button>
      </div>
      <div class="quiz-score-banner" id="quizScoreBanner_${quizType}"></div>
    `;
    html += '</div>';

    container.innerHTML = html;
    if (global.VLabUI && typeof global.VLabUI.renderMath === 'function') {
      global.VLabUI.renderMath(container);
    }

    const submitBtn = document.getElementById(`submitQuizBtn_${quizType}`);
    const retakeBtn = document.getElementById(`retakeQuizBtn_${quizType}`);
    const scoreBanner = document.getElementById(`quizScoreBanner_${quizType}`);

    submitBtn.addEventListener('click', () => {
      let unanswered = 0;
      quiz.questions.forEach((q) => {
        if (!container.querySelector(`input[name="${q.id}"]:checked`)) unanswered++;
      });
      if (unanswered > 0) {
        scoreBanner.className = 'quiz-score-banner show';
        scoreBanner.style.backgroundColor = '#fffaf3';
        scoreBanner.style.borderColor = '#f5cfa0';
        scoreBanner.style.color = '#8a4b08';
        scoreBanner.textContent = `Please answer all ${total} questions before submitting (${unanswered} remaining).`;
        return;
      }

      let score = 0;
      quiz.questions.forEach((q) => {
        const card = container.querySelector(`[data-qid="${q.id}"]`);
        const selected = card.querySelector(`input[name="${q.id}"]:checked`);
        const selectedVal = Number(selected.value);
        const fb = document.getElementById(`fb_${q.id}`);
        const labels = card.querySelectorAll('.quiz-option-label');

        labels.forEach((lbl) => {
          const idx = Number(lbl.getAttribute('data-opt-index'));
          lbl.classList.remove('correct-opt', 'wrong-opt');
          if (idx === q.correctIndex) {
            lbl.classList.add('correct-opt');
          } else if (idx === selectedVal && selectedVal !== q.correctIndex) {
            lbl.classList.add('wrong-opt');
          }
          lbl.querySelector('input').disabled = true;
        });

        if (selectedVal === q.correctIndex) {
          score++;
          fb.className = 'quiz-feedback show is-correct';
          fb.innerHTML = `<strong>Correct!</strong> ${q.explanation}`;
        } else {
          fb.className = 'quiz-feedback show is-wrong';
          fb.innerHTML = `<strong>Incorrect.</strong> Correct answer: <strong>${letters[q.correctIndex]}</strong>. ${q.explanation}`;
        }
      });

      scoreBanner.className = 'quiz-score-banner show';
      scoreBanner.style.backgroundColor = '#f0f7fc';
      scoreBanner.style.borderColor = '#b8d8ee';
      scoreBanner.style.color = '#1c4d6e';
      scoreBanner.innerHTML = `Final Score: ${score} / ${total} (${Math.round((score / total) * 100)}%)`;

      try {
        localStorage.setItem(quiz.storageKey, String(score));
      } catch (e) { /* ignore */ }

      submitBtn.style.display = 'none';
      retakeBtn.style.display = 'inline-flex';
      if (global.VLabUI && typeof global.VLabUI.renderMath === 'function') {
        global.VLabUI.renderMath(container);
      }
    });

    retakeBtn.addEventListener('click', () => {
      renderQuiz(containerId, quizType);
    });
  }

  global.VLabQuiz = {
    renderQuiz
  };
})(window);
