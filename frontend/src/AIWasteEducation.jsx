
import { useEffect, useState } from "react";

const lessons = [
  {
    name: "Wet Waste",
    icon: "🥬",
    color: "#e8f5e9",
    description: "Organic waste that can decompose naturally.",
    examples: "Vegetable peels, fruit waste, leftover food and tea leaves.",
    tips: "Keep wet waste in a separate covered bin. Compost suitable food and garden waste."
  },
  {
    name: "Dry Waste",
    icon: "📦",
    color: "#fff4df",
    description: "Non-wet household waste that may be reusable or recyclable.",
    examples: "Clean packaging, cardboard and certain household materials.",
    tips: "Keep dry waste clean and dry. Separate recyclable materials before disposal."
  },
  {
    name: "Plastic",
    icon: "🥤",
    color: "#e3f2fd",
    description: "Plastic items that may be recyclable depending on their type.",
    examples: "Plastic bottles, containers and packaging.",
    tips: "Empty and rinse recyclable containers. Follow your local recycling guidelines."
  },
  {
    name: "Metal",
    icon: "🥫",
    color: "#f3e5f5",
    description: "Metal materials that can often be recycled.",
    examples: "Aluminium cans, steel tins and metal containers.",
    tips: "Keep metal items separate and empty. Handle sharp edges carefully."
  },
  {
    name: "Paper",
    icon: "📄",
    color: "#fff8e1",
    description: "Paper-based materials that can often be recycled.",
    examples: "Newspapers, notebooks, cardboard and office paper.",
    tips: "Keep paper dry and free from food contamination before recycling."
  }
];

const quizQuestions = [
  {
    question: "Where should vegetable peels generally go?",
    options: ["Wet Waste", "Metal", "Plastic", "E-waste"],
    answer: "Wet Waste",
    explanation: "Vegetable peels are organic materials and are generally suitable for wet waste or composting."
  },
  {
    question: "What should you do before recycling a plastic bottle?",
    options: [
      "Fill it with water",
      "Empty and rinse it",
      "Mix it with food waste",
      "Burn it"
    ],
    answer: "Empty and rinse it",
    explanation: "Empty and rinse recyclable bottles, then follow local recycling instructions."
  },
  {
    question: "Which material should be kept dry for recycling?",
    options: ["Leftover food", "Wet leaves", "Paper", "Fruit peels"],
    answer: "Paper",
    explanation: "Clean and dry paper is generally easier to recycle."
  },
  {
    question: "Which of these is a metal waste item?",
    options: ["Banana peel", "Aluminium can", "Newspaper", "Plastic bag"],
    answer: "Aluminium can",
    explanation: "Aluminium cans are metal items and are commonly recyclable."
  },
  {
    question: "What is composting mainly used for?",
    options: [
      "Processing organic waste",
      "Making plastic",
      "Burning metal",
      "Mixing electronic waste"
    ],
    answer: "Processing organic waste",
    explanation: "Composting turns suitable organic materials into a useful soil amendment."
  }
];

const welcomeMessage = {
  role: "assistant",
  text: "Hello! I am EcoAI. Ask me about waste segregation, recycling or composting.",
  timestamp: Date.now()
};

function getSavedMessages(uid) {
  if (!uid || typeof window === "undefined") {
    return [{ ...welcomeMessage }];
  }

  try {
    const saved = localStorage.getItem(`ecoscan_ecoai_chat_${uid}`);

    if (!saved) return [{ ...welcomeMessage }];

    const parsed = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [{ ...welcomeMessage }];

    return parsed.filter(
      (message) =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.text === "string"
    );
  } catch (error) {
    console.error("Chat history loading error:", error);
    return [{ ...welcomeMessage }];
  }
}

function AIWasteEducation({ currentUser }) {
  const [selectedLesson, setSelectedLesson] = useState(lessons[0]);

  // QUIZ STATES
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState("");
  const [score, setScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [answerHistory, setAnswerHistory] = useState([]);

  // CHAT STATES
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState(
    () => getSavedMessages(currentUser?.uid)
  );
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");

  const chatStorageKey = currentUser?.uid
    ? `ecoscan_ecoai_chat_${currentUser.uid}`
    : null;

  // LOAD CHAT HISTORY
  useEffect(() => {
    setMessages(getSavedMessages(currentUser?.uid));
    setChatError("");
  }, [currentUser?.uid]);

  // SAVE CHAT HISTORY
  useEffect(() => {
    if (!chatStorageKey) return;

    try {
      localStorage.setItem(
        chatStorageKey,
        JSON.stringify(messages)
      );
    } catch (error) {
      console.error("Chat history saving error:", error);
      setChatError("Unable to save chat history in this browser.");
    }
  }, [messages, chatStorageKey]);

  // CLEAR CHAT
  const clearChat = () => {
    if (chatLoading) return;

    setMessages([{ ...welcomeMessage, timestamp: Date.now() }]);
    setChatError("");

    if (chatStorageKey) {
      try {
        localStorage.removeItem(chatStorageKey);
      } catch (error) {
        console.error("Clear chat error:", error);
      }
    }
  };

  // SEND QUESTION TO ECOAI
  const sendQuestion = async () => {
    const question = chatInput.trim();

    if (!question || chatLoading) return;

    if (!currentUser) {
      setChatError("Please login to use EcoAI.");
      return;
    }

    setChatError("");

    setMessages((old) => [
      ...old,
      {
        role: "user",
        text: question,
        timestamp: Date.now()
      }
    ]);

    setChatInput("");
    setChatLoading(true);

    try {
      const token = await currentUser.getIdToken();

      const response = await fetch(
       "https://eco-scan-clg.onrender.com/api/ai-education"
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ question })
        }
      );

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error(
          "Invalid server response. Please check the backend."
        );
      }

      if (!response.ok) {
        throw new Error(
          data.message ||
          `EcoAI request failed. Server status: ${response.status}`
        );
      }

      if (!data.success || !data.answer) {
        throw new Error(
          data.message || "EcoAI could not generate an answer."
        );
      }

      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: data.answer,
          timestamp: Date.now()
        }
      ]);
    } catch (error) {
      console.error("EcoAI Error:", error);

      let errorMessage = error.message;

      if (error instanceof TypeError) {
        errorMessage =
          "Cannot connect to EcoAI. Please check whether the backend is running.";
      }

      setChatError(errorMessage || "Something went wrong. Please try again.");

      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: errorMessage || "Unable to connect to EcoAI.",
          timestamp: Date.now()
        }
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // QUIZ ANSWER CHECK
  const submitAnswer = () => {
    if (!selectedAnswer || answered || quizFinished) return;

    const currentQuestion = quizQuestions[questionIndex];
    const correct = selectedAnswer === currentQuestion.answer;

    if (correct) {
      setScore((old) => old + 1);
      setFeedback("Correct answer! 🎉 " + currentQuestion.explanation);
    } else {
      setFeedback(
        "Incorrect answer. The correct answer is: " +
        currentQuestion.answer +
        ". " +
        currentQuestion.explanation
      );
    }

    setAnswerHistory((old) => [
      ...old,
      {
        question: currentQuestion.question,
        selected: selectedAnswer,
        correctAnswer: currentQuestion.answer,
        isCorrect: correct
      }
    ]);

    setAnswered(true);
  };

  // NEXT QUESTION
  const nextQuestion = () => {
    if (!answered) return;

    if (questionIndex === quizQuestions.length - 1) {
      setQuizFinished(true);
    } else {
      setQuestionIndex((old) => old + 1);
      setSelectedAnswer("");
      setAnswered(false);
      setFeedback("");
    }
  };

  // RESTART QUIZ
  const restartQuiz = () => {
    setQuestionIndex(0);
    setSelectedAnswer("");
    setScore(0);
    setQuizFinished(false);
    setAnswered(false);
    setFeedback("");
    setAnswerHistory([]);
  };

  const currentQuestion = quizQuestions[questionIndex];

  const percentage = Math.round(
    (score / quizQuestions.length) * 100
  );

  const questionProgress = quizFinished
    ? 100
    : Math.round(
        ((questionIndex + (answered ? 1 : 0)) /
          quizQuestions.length) *
          100
      );

  const performance =
    percentage === 100
      ? "Outstanding! Perfect score. You are an Eco Champion! 🏆"
      : percentage >= 80
      ? "Excellent work! You have a strong understanding of waste management. 🌱"
      : percentage >= 60
      ? "Good job! Keep learning and improving your eco knowledge. ♻️"
      : percentage >= 40
      ? "Nice effort! Review the learning guide and try again."
      : "Keep practising! Every small step helps you become more eco-aware.";

  return (
    <div className="education-page">

      {/* EDUCATION HERO */}
      <section className="education-hero">
        <div>
          <span className="education-tag">
            🌱 LEARN • RECYCLE • REPEAT
          </span>

          <h1>Welcome to Eco Learning!</h1>

          <p>
            Learn how to segregate waste, discover recycling tips
            and build sustainable habits with EcoScan.
          </p>
        </div>

        <div className="education-hero-icon">🌍</div>
      </section>

      {/* WASTE LEARNING CENTRE */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>♻ Waste Learning Centre</h2>
            <p>Select a category to learn how to manage that waste.</p>
          </div>
        </div>

        <div className="education-categories">
          {lessons.map((lesson) => (
            <button
              key={lesson.name}
              type="button"
              className={
                selectedLesson.name === lesson.name
                  ? "education-category active"
                  : "education-category"
              }
              onClick={() => setSelectedLesson(lesson)}
            >
              <span>{lesson.icon}</span>
              <strong>{lesson.name}</strong>
            </button>
          ))}
        </div>

        <div className="education-lesson">
          <div
            className="education-lesson-icon"
            style={{ background: selectedLesson.color }}
          >
            {selectedLesson.icon}
          </div>

          <div>
            <h3>{selectedLesson.name}</h3>
            <p>{selectedLesson.description}</p>
            <p>
              <strong>Examples:</strong> {selectedLesson.examples}
            </p>
            <p>
              <strong>How to manage it:</strong> {selectedLesson.tips}
            </p>
          </div>
        </div>
      </section>

      {/* RECYCLING TIPS */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>💡 Smart Recycling Tips</h2>
            <p>Simple habits that can make a positive difference.</p>
          </div>
        </div>

        <div className="education-tips">
          <article className="education-tip-card">
            <span>🥗</span>
            <h3>Compost Organic Waste</h3>
            <p>Use suitable fruit and vegetable scraps to make compost.</p>
          </article>

          <article className="education-tip-card">
            <span>🧴</span>
            <h3>Clean Recyclables</h3>
            <p>Empty and rinse containers before placing them for recycling.</p>
          </article>

          <article className="education-tip-card">
            <span>📰</span>
            <h3>Reuse Paper</h3>
            <p>Use both sides of paper and recycle clean, dry paper materials.</p>
          </article>

          <article className="education-tip-card">
            <span>🛍️</span>
            <h3>Reduce Single-use Items</h3>
            <p>Choose reusable bags and bottles whenever practical.</p>
          </article>
        </div>
      </section>

      {/* ASK ECOAI */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>🤖 Ask EcoAI</h2>
            <p>Your AI assistant for waste management questions.</p>
          </div>

          <span className="ai-badge">AI POWERED</span>
        </div>

        <div className="eco-chat">
          <div
            className="education-heading"
            style={{
              padding: "12px 16px",
              borderBottom: "1px solid #e5e7eb"
            }}
          >
            <div>
              <strong>🌱 EcoAI Assistant</strong>
              <p style={{ margin: "4px 0 0", fontSize: "12px" }}>
                {currentUser ? "Ready to help you" : "Login required"}
              </p>
            </div>

            <button
              type="button"
              className="primary-btn"
              onClick={clearChat}
              disabled={chatLoading}
            >
              Clear Chat
            </button>
          </div>

          <div className="eco-chat-messages">
            {messages.map((message, index) => (
              <div
                key={`${message.timestamp}-${index}`}
                className={`eco-chat-message ${message.role}`}
              >
                <strong>
                  {message.role === "user" ? "You" : "EcoAI"}
                </strong>

                <p style={{ whiteSpace: "pre-wrap" }}>
                  {message.text}
                </p>

                <small
                  style={{
                    display: "block",
                    fontSize: "11px",
                    opacity: 0.65,
                    marginTop: "5px"
                  }}
                >
                  {message.timestamp
                    ? new Date(message.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit"
                      })
                    : ""}
                </small>
              </div>
            ))}

            {chatLoading && (
              <div className="eco-chat-message assistant">
                <strong>EcoAI</strong>
                <p>Thinking... 🌱</p>
              </div>
            )}
          </div>

          {chatError && (
            <p
              role="alert"
              style={{
                color: "#b42318",
                padding: "8px 14px",
                fontSize: "13px"
              }}
            >
              {chatError}
            </p>
          )}

          <form
            className="eco-chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              sendQuestion();
            }}
          >
            <input
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Ask about recycling, waste segregation..."
              maxLength={500}
              disabled={chatLoading}
            />

            <button
              type="submit"
              className="primary-btn"
              disabled={!chatInput.trim() || chatLoading}
            >
              {chatLoading ? "Sending..." : "Send →"}
            </button>
          </form>
        </div>
      </section>

      {/* ECO KNOWLEDGE QUIZ */}
      <section className="education-section">
        <div className="education-heading">
          <div>
            <h2>🧠 Eco Knowledge Quiz</h2>
            <p>Test what you have learned about waste management.</p>
          </div>

          <span className="ai-badge">
            {quizFinished
              ? "COMPLETED"
              : `${questionIndex + 1}/${quizQuestions.length}`}
          </span>
        </div>

        <div className="eco-quiz">

          {quizFinished ? (
            <div className="eco-quiz-result">
              <span style={{ fontSize: "42px" }}>
                {percentage >= 80 ? "🏆" : percentage >= 40 ? "🌱" : "📚"}
              </span>

              <h2>Quiz Completed!</h2>

              <p>
                Your Score:{" "}
                <strong>
                  {score} / {quizQuestions.length}
                </strong>
              </p>

              <h2>{percentage}%</h2>

              <p>Overall Performance</p>

              <div
                className="quiz-progress-track"
                style={{ marginTop: "15px" }}
              >
                <div
                  className="quiz-progress-fill"
                  style={{ width: `${percentage}%` }}
                />
              </div>

              <h3>{performance}</h3>

              <p>
                Correct answers: {score} | Incorrect answers:{" "}
                {quizQuestions.length - score}
              </p>

              <div className="quiz-review">
                <h3>Answer Review</h3>

                {answerHistory.map((item, index) => (
                  <div
                    key={index}
                    className="quiz-review-item"
                  >
                    <strong>
                      {index + 1}. {item.question}
                    </strong>

                    <p>
                      Your answer: {item.selected}{" "}
                      {item.isCorrect ? "✓" : "✕"}
                    </p>

                    {!item.isCorrect && (
                      <p>
                        Correct answer: {item.correctAnswer}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="primary-btn"
                onClick={restartQuiz}
              >
                ↻ Try Again
              </button>
            </div>
          ) : (
            <>
              <div className="quiz-progress-header">
                <span>
                  Question {questionIndex + 1} of {quizQuestions.length}
                </span>

                <strong>{questionProgress}% Completed</strong>
              </div>

              <div className="quiz-progress-track">
                <div
                  className="quiz-progress-fill"
                  style={{ width: `${questionProgress}%` }}
                />
              </div>

              <h3>{currentQuestion.question}</h3>

              <div className="eco-quiz-options">
                {currentQuestion.options.map((option) => {
                  const isCorrect =
                    answered && option === currentQuestion.answer;

                  const isWrong =
                    answered &&
                    selectedAnswer === option &&
                    option !== currentQuestion.answer;

                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={answered}
                      className={
                        isCorrect || isWrong || selectedAnswer === option
                          ? "eco-quiz-option selected"
                          : "eco-quiz-option"
                      }
                      style={{
                        border: isCorrect
                          ? "2px solid #16a34a"
                          : isWrong
                          ? "2px solid #dc2626"
                          : undefined,
                        background: isCorrect
                          ? "#dcfce7"
                          : isWrong
                          ? "#fee2e2"
                          : undefined
                      }}
                      onClick={() => setSelectedAnswer(option)}
                    >
                      {option}
                      {isCorrect ? " ✓" : ""}
                      {isWrong ? " ✕" : ""}
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <p
                  role="status"
                  style={{
                    padding: "12px",
                    margin: "14px 0",
                    borderRadius: "10px",
                    background:
                      selectedAnswer === currentQuestion.answer
                        ? "#dcfce7"
                        : "#fee2e2",
                    color: "#172b20"
                  }}
                >
                  {feedback}
                </p>
              )}

              {!answered ? (
                <button
                  type="button"
                  className="primary-btn"
                  disabled={!selectedAnswer}
                  onClick={submitAnswer}
                >
                  Check Answer
                </button>
              ) : (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={nextQuestion}
                >
                  {questionIndex === quizQuestions.length - 1
                    ? "View Final Result →"
                    : "Next Question →"}
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default AIWasteEducation;
